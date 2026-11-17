import mongoose from 'mongoose';
import { notifyAssignedAdvisorOfSlotChange } from './advisorSlotNotificationService.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import User from '../models/User.js';
import Course from '../models/Course.js';
import { loadMySchedule } from './studentScheduleViewService.js';
import { checkDeadline, deadlineAvailability } from './academicTermService.js';
import { ApiError } from '../utils/ApiError.js';

const id = value => String(value?._id ?? value ?? '');
const reviewStatus = 'Ready for Student Review';
const snapshot = slot => Object.fromEntries(['slotId', 'day', 'startTime', 'endTime', 'room', 'groupNumber']
  .map(key => [key, slot[key]]));

/* Integration contract for the workload's separate feature implementations:
 * - slotAllocationBuilderService (76-78) writes Schedule.selectedCourses and
 *   assignedSlots using the existing Schedule schema, including course,
 *   courseOffering, offering slotId, componentType and saved meeting details.
 * - scheduleValidationService (79) maintains validationIssues; the shared
 *   studentScheduleViewService (32-33) additionally checks slot completeness.
 * - scheduleLifecycleService (80-82) persists Schedule.status, version and
 *   timestamps. Schedule.status is authoritative, including after reopening;
 *   historical processedAt metadata does not override a new review-ready state.
 * - Tracking (41) and slotChangeAdjudicationService (42-48) read/update the same
 *   SlotChangeRequest model. currentSlot is a server-saved snapshot, and slotId
 *   is the CourseOffering slot id, not the Schedule assignedSlots subdocument id.
 * - Adjudication (42, 48) must UPDATE the existing request, preserving student,
 *   term, schedule, course, componentType, currentSlot and preferenceNote.
 *   Withdrawal writes status='Withdrawn'; decisions write status='Approved' or
 *   'Rejected', responseNote (optional), resolvedBy (staff User id), resolvedAt.
 *   Approval also writes approvedReplacementSlot with slotId, day, startTime,
 *   endTime, room and groupNumber. Req 41 reads these persisted fields directly;
 *   it does not call the adjudication service or re-read a mutable assignment.
 * - Req 81 must refuse processing while a request for that schedule is Pending.
 *   Req 48 leaves Schedule.status='Ready for Student Review' until processing.
 * - Lifecycle processing and adjudication must guard their own writes against
 *   pending requests/stale assignments in transactions on the same Schedule.
 *   This service serializes submissions against edits but never approves them.
 * No imports from unfinished lifecycle/adjudication modules are required.
 */

function requireStudent(user) {
  if (!user?._id) throw new ApiError(401, 'Please sign in to continue.');
  if (user.role !== 'Advising Student') throw new ApiError(403, 'Only advising students can request a slot change.');
}

function requireReview(schedule) {
  if (!schedule || schedule.scheduleType !== 'Advising' || schedule.status !== reviewStatus) {
    throw new ApiError(409, 'A completed advising schedule must be Ready for Student Review before requesting a slot change.');
  }
}

export async function getSlotChangeContext(user) {
  requireStudent(user);
  // Reuse the visibility/completeness checks; incomplete drafts stay hidden.
  const { term, schedule } = await loadMySchedule(user);
  const availability = deadlineAvailability(term, 'advising');
  if (!schedule || schedule.scheduleType !== 'Advising' || schedule.status !== reviewStatus) {
    availability.allowed = false;
    availability.reason = !term ? 'No current academic term is configured.'
      : 'Your completed advising schedule must be Ready for Student Review.';
  }
  const visible = schedule?.scheduleType === 'Advising' && schedule.status === reviewStatus;
  return {
    term: term ? { id: id(term), name: term.name, advisingDeadline: term.advisingDeadline } : null,
    schedule: schedule ? { id: id(schedule), status: schedule.status, version: schedule.version } : null,
    availability,
    slots: visible ? schedule.assignedSlots.map(slot => {
      const course = schedule.selectedCourses.find(item => id(item.course) === id(slot.course));
      return { ...snapshot(slot), slotId: id(slot.slotId), courseId: id(slot.course), componentType: slot.componentType,
        courseCode: course?.courseCode || course?.course?.code, courseName: course?.courseName || course?.course?.name };
    }) : [],
  };
}

export async function createSlotChangeRequest(user, body) {
  requireStudent(user);
  const fields = ['scheduleId', 'courseId', 'componentType', 'currentSlotId', 'preferenceNote'];
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !fields.includes(key))) {
    throw new ApiError(400, 'Submit only the schedule, course, component, current slot and optional preference note.');
  }
  for (const key of ['scheduleId', 'courseId', 'currentSlotId']) {
    if (typeof body[key] !== 'string' || !mongoose.isObjectIdOrHexString(body[key])) throw new ApiError(400, `Invalid ${key}.`);
  }
  if (!['lecture', 'tutorial', 'lab'].includes(body.componentType)) throw new ApiError(400, 'Select a lecture, tutorial or lab.');
  if (body.preferenceNote !== undefined && (typeof body.preferenceNote !== 'string' || body.preferenceNote.length > 2000)) {
    throw new ApiError(400, 'The preference note must be text of at most 2000 characters.');
  }
  const { term, schedule } = await loadMySchedule(user);
  requireReview(schedule);
  checkDeadline(term, 'advising');
  if (id(schedule) !== body.scheduleId) throw new ApiError(409, 'Your schedule has changed. Refresh before submitting.');
  const slot = schedule.assignedSlots.find(item => id(item.course) === body.courseId
    && item.componentType === body.componentType && id(item.slotId) === body.currentSlotId);
  if (!slot) throw new ApiError(400, 'The selected course, component and current slot must belong to your assigned schedule.');

  return SlotChangeRequest.db.transaction(async session => {
    const currentTerm = await AcademicTerm.findOne({ _id: term._id, isCurrent: true }).session(session).lean();
    checkDeadline(currentTerm, 'advising');
    // Serialize submissions against this schedule and concurrent processing/editing.
    // Only the concurrency token changes; assignments and schedule status stay intact.
    const locked = await Schedule.findOneAndUpdate({ _id: schedule._id, student: user._id, term: term._id,
      scheduleType: 'Advising', status: reviewStatus, version: schedule.version, updatedAt: schedule.updatedAt },
    { $inc: { __v: 1 } }, { session, new: true });
    if (!locked) throw new ApiError(409, 'Your schedule has changed. Refresh before submitting.');
    const duplicate = await SlotChangeRequest.exists({ student: user._id, schedule: schedule._id,
      course: slot.course, componentType: slot.componentType, 'currentSlot.slotId': slot.slotId, status: 'Pending' }).session(session);
    if (duplicate) throw new ApiError(409, 'You already have a pending request for this assigned slot.');
    const student = await User.findById(user._id).select('assignedAdvisor').session(session).lean();
    const [request] = await SlotChangeRequest.create([{
      student: user._id, advisor: student?.assignedAdvisor || undefined, term: term._id, schedule: schedule._id,
      course: slot.course, componentType: slot.componentType, currentSlot: snapshot(slot),
      preferenceNote: body.preferenceNote?.trim() || '', status: 'Pending',
    }], { session });
    await notifyAssignedAdvisorOfSlotChange({ request, event: 'submitted', session });
    checkDeadline(await AcademicTerm.findOne({ _id: term._id, isCurrent: true }).session(session).lean(), 'advising');
    return { request: { id: id(request), status: request.status, courseId: id(request.course),
      componentType: request.componentType, currentSlot: { ...snapshot(slot), slotId: id(slot.slotId) },
      preferenceNote: request.preferenceNote, createdAt: request.createdAt } };
  });
}

// History remains readable after the deadline, processing, or a term rollover.
// Never use a client-supplied student id or restrict history to the current term.
export async function listMySlotChangeRequests(user, query = {}) {
  requireStudent(user);
  const parsePage = (value, fallback, maximum) => {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) throw new ApiError(400, 'Invalid request pagination.');
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number > maximum) throw new ApiError(400, 'Invalid request pagination.');
    return number;
  };
  const page = parsePage(query.page, 1, Number.MAX_SAFE_INTEGER);
  const limit = parsePage(query.limit, 20, 100);
  if (!Number.isSafeInteger((page - 1) * limit)) throw new ApiError(400, 'Invalid request pagination.');
  const filter = { student: user._id };
  if (query.status !== undefined) {
    if (!['Pending', 'Approved', 'Rejected', 'Withdrawn'].includes(query.status)) throw new ApiError(400, 'Invalid slot-change request status.');
    filter.status = query.status;
  }
  const [records, total] = await Promise.all([
    SlotChangeRequest.find(filter)
      .select('term schedule course componentType currentSlot approvedReplacementSlot preferenceNote status responseNote resolvedBy resolvedAt createdAt updatedAt')
      .populate({ path: 'course', model: Course, select: 'code name' })
      .populate({ path: 'term', model: AcademicTerm, select: 'name academicYear season' })
      .populate({ path: 'resolvedBy', model: User, select: 'fullName role' })
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    SlotChangeRequest.countDocuments(filter),
  ]);
  const slotSummary = slot => slot?.slotId ? { ...snapshot(slot), slotId: id(slot.slotId) } : null;
  return {
    items: records.map(record => ({
      id: id(record), scheduleId: id(record.schedule),
      course: { id: id(record.course), code: record.course?.code || 'Unavailable course', name: record.course?.name || '' },
      term: record.term ? { id: id(record.term), name: record.term.name || 'Unavailable term',
        academicYear: record.term.academicYear || '', season: record.term.season || '' } : null,
      componentType: record.componentType, status: record.status,
      currentSlot: slotSummary(record.currentSlot),
      approvedReplacementSlot: record.status === 'Approved' ? slotSummary(record.approvedReplacementSlot) : null,
      preferenceNote: record.preferenceNote || '', responseNote: record.responseNote || '',
      resolvedBy: record.resolvedBy ? { fullName: record.resolvedBy.fullName || 'Staff member', role: record.resolvedBy.role } : null,
      resolvedAt: record.resolvedAt || null, createdAt: record.createdAt, updatedAt: record.updatedAt,
    })),
    total, page, limit,
  };
}
