import AcademicTerm from '../models/AcademicTerm.js';
import { notifyAssignedAdvisorOfSlotChange } from './advisorSlotNotificationService.js';
import { notifyStudent } from './studentNotificationService.js';
import ActivityLog from '../models/ActivityLog.js';
import CourseOffering from '../models/CourseOffering.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import Schedule from '../models/Schedule.js';
import User from '../models/User.js';
import Course from '../models/Course.js';
import { ApiError } from '../utils/ApiError.js';
import { bodyFields, enumeration, objectId, pagination, searchText } from '../utils/adminValidation.js';
import { assertTermEditable, checkDeadline } from './academicTermService.js';
import { evaluateReplacement, findAssignedSlot } from './slotComparisonService.js';

export const REQUEST_STATUSES = ['Pending', 'Approved', 'Rejected', 'Withdrawn'];

const STAFF_ROLES = ['Advisor', 'Coordinator'];
const id = value => String(value?._id ?? value ?? '');
const slotSummary = slot => (slot?.slotId ? {
  slotId: id(slot.slotId), groupNumber: slot.groupNumber ?? null, day: slot.day ?? null,
  startTime: slot.startTime ?? null, endTime: slot.endTime ?? null, room: slot.room ?? null,
} : null);

function requireStaff(actor) {
  if (!actor?._id || !STAFF_ROLES.includes(actor.role)) {
    throw new ApiError(403, 'Only advisors and coordinators can review slot-change requests.');
  }
}

/*
 * Req 43 visibility. An Advisor sees requests from the advising students currently assigned to them, so a
 * reassignment (Req 14) moves a student's requests to the new advisor. A Coordinator sees every advising-student
 * request and may narrow it to one advisor, or to students without an advisor.
 */
function studentScope(actor, advisorFilter) {
  if (actor.role === 'Advisor') return { assignedAdvisor: actor._id };
  if (advisorFilter === undefined || advisorFilter === '') return null;
  if (advisorFilter === 'unassigned') return { assignedAdvisor: null };
  return { assignedAdvisor: objectId(advisorFilter) };
}

// Validate calendar dates; the query below compares the Cairo dates shown in the table.
function calendarDate(value, label) {
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new ApiError(400, `Invalid ${label}.`);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new ApiError(400, `Invalid ${label}.`);
  return value;
}

const populateRequest = query => query
  .populate({ path: 'student', model: User, select: 'fullName email studentId major currentSemester assignedAdvisor',
    populate: { path: 'assignedAdvisor', model: User, select: 'fullName email' } })
  .populate({ path: 'course', model: Course, select: 'code name' })
  .populate({ path: 'term', select: 'name academicYear season' })
  .populate({ path: 'resolvedBy', model: User, select: 'fullName role' });

function present(record) {
  const advisor = record.student?.assignedAdvisor;
  return {
    id: id(record),
    status: record.status,
    componentType: record.componentType,
    student: record.student ? {
      id: id(record.student), fullName: record.student.fullName, studentId: record.student.studentId ?? null,
      email: record.student.email, major: record.student.major ?? null, currentSemester: record.student.currentSemester ?? null,
    } : null,
    advisor: advisor ? { id: id(advisor), fullName: advisor.fullName, email: advisor.email } : null,
    course: { id: id(record.course), code: record.course?.code ?? 'Unavailable course', name: record.course?.name ?? '' },
    term: record.term ? { id: id(record.term), name: record.term.name, academicYear: record.term.academicYear, season: record.term.season } : null,
    scheduleId: id(record.schedule),
    currentSlot: slotSummary(record.currentSlot),
    approvedReplacementSlot: record.status === 'Approved' ? slotSummary(record.approvedReplacementSlot) : null,
    preferenceNote: record.preferenceNote || '',
    responseNote: record.responseNote || '',
    resolvedBy: record.resolvedBy ? { fullName: record.resolvedBy.fullName, role: record.resolvedBy.role } : null,
    resolvedAt: record.resolvedAt ?? null,
    submittedAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/* Req 43-45: the request list with search (student ID, name or course code) and filters (status, advisor, course, dates). */
export async function listRequests(actor, query = {}) {
  requireStaff(actor);
  const { page, limit } = pagination(query);
  const clauses = [];

  const scope = studentScope(actor, query.advisorId);
  if (scope) clauses.push({ student: { $in: await User.distinct('_id', { role: 'Advising Student', ...scope }) } });

  if (query.status) clauses.push({ status: enumeration(query.status, REQUEST_STATUSES, 'request status') });
  if (query.courseId) clauses.push({ course: objectId(query.courseId) });

  const from = calendarDate(query.submittedFrom, 'start date');
  const to = calendarDate(query.submittedTo, 'end date');
  if (from && to && from > to) throw new ApiError(400, 'Start date must be on or before end date.');
  if (from || to) {
    const day = { $dateToString: { date: '$createdAt', format: '%Y-%m-%d', timezone: 'Africa/Cairo' } };
    clauses.push({ $expr: { $and: [
      ...(from ? [{ $gte: [day, from] }] : []),
      ...(to ? [{ $lte: [day, to] }] : []),
    ] } });
  }

  const search = searchText(query.search);
  if (search) {
    const pattern = new RegExp(search, 'i');
    const [studentIds, courseIds] = await Promise.all([
      User.distinct('_id', { role: 'Advising Student', $or: [{ studentId: pattern }, { fullName: pattern }] }),
      Course.distinct('_id', { code: pattern }),
    ]);
    clauses.push({ $or: [{ student: { $in: studentIds } }, { course: { $in: courseIds } }] });
  }

  const filter = clauses.length ? { $and: clauses } : {};
  const [records, total] = await Promise.all([
    populateRequest(SlotChangeRequest.find(filter)).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    SlotChangeRequest.countDocuments(filter),
  ]);
  return { items: records.map(present), total, page, limit };
}

/* Choices for the filter panel: only courses that actually have requests in the caller's scope, and advisors for a Coordinator. */
export async function getFilterOptions(actor) {
  requireStaff(actor);
  const scope = studentScope(actor);
  const base = scope ? { student: { $in: await User.distinct('_id', { role: 'Advising Student', ...scope }) } } : {};
  const [courseIds, advisors] = await Promise.all([
    SlotChangeRequest.distinct('course', base),
    actor.role === 'Coordinator'
      ? User.find({ role: 'Advisor', isAdvisingActive: true }).select('fullName email').sort({ fullName: 1 }).lean()
      : [],
  ]);
  const courses = await Course.find({ _id: { $in: courseIds } }).select('code name').sort({ code: 1 }).lean();
  return {
    statuses: REQUEST_STATUSES,
    courses: courses.map(course => ({ id: id(course), code: course.code, name: course.name })),
    advisors: advisors.map(advisor => ({ id: id(advisor), fullName: advisor.fullName, email: advisor.email })),
  };
}

/*
 * Loads one request the caller is allowed to see. Out-of-scope requests answer 404 rather than 403 so an Advisor
 * cannot discover requests of other advisors' students. Shared by the details, comparison and decision services.
 */
export async function loadScopedRequest(actor, requestId, session = null) {
  requireStaff(actor);
  const request = await SlotChangeRequest.findById(objectId(requestId)).session(session);
  const student = request && await User.findOne({ _id: request.student, role: 'Advising Student' })
    .select('fullName studentId major assignedAdvisor').session(session).lean();
  if (!request || !student || (actor.role === 'Advisor' && id(student.assignedAdvisor) !== id(actor))) {
    throw new ApiError(404, 'Slot-change request not found.');
  }
  return { request, student };
}

/*
 * Why a request cannot be approved right now, or null when it can. Rejecting only needs the request to be Pending;
 * approving also changes the schedule, so it needs a review-ready schedule and an open advising period.
 * Used by the details view to enable the buttons and again inside the approval transaction to enforce the same rule.
 */
function approvalBlock(request, schedule, term) {
  if (request.status !== 'Pending') return `This request is already ${request.status.toLowerCase()}.`;
  if (!schedule || schedule.scheduleType !== 'Advising' || schedule.status !== 'Ready for Student Review') {
    return 'The schedule must be Ready for Student Review before a slot change can be approved.';
  }
  if (!term?.isCurrent) return 'This request belongs to a term that is no longer current.';
  try {
    assertTermEditable(term);
    checkDeadline(term, 'advising');
  } catch (error) {
    if (error.status !== 409) throw error;
    return error.message;
  }
  return null;
}

/* Req 46: the full details of one request selected from the list, including whether it can be approved or rejected. */
export async function getRequestDetails(actor, requestId) {
  const { request } = await loadScopedRequest(actor, requestId);
  const [record, schedule, term] = await Promise.all([
    populateRequest(SlotChangeRequest.findById(request._id)).lean(),
    Schedule.findById(request.schedule).select('status version scheduleType').lean(),
    AcademicTerm.findById(request.term).select('isCurrent advisingDeadline termEndDate').lean(),
  ]);
  const approveBlockedReason = approvalBlock(request, schedule, term);
  return {
    request: present(record),
    schedule: schedule ? { id: id(schedule), status: schedule.status, version: schedule.version, scheduleType: schedule.scheduleType } : null,
    decision: { canReject: request.status === 'Pending', canApprove: approveBlockedReason === null, approveBlockedReason },
  };
}

const optionalNote = value => {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string' || value.length > 2000) throw new ApiError(400, 'The response note must be text of at most 2000 characters.');
  return value.trim();
};
const resolvedConflict = new ApiError(409, 'This request has already been resolved or withdrawn. Refresh the list.');

async function presentById(requestId) {
  return present(await populateRequest(SlotChangeRequest.findById(requestId)).lean());
}

/*
 * Req 48: approve or reject a pending request. Rejecting only closes the request. Approving moves the student to the chosen
 * slot and does everything in ONE transaction: it re-checks the request, schedule, deadline and replacement rules, moves one
 * seat from the old slot to the new one (conditional on the exact capacity that was read, so two approvals can never take the
 * same last seat), updates the schedule, resolves the request and writes the audit entry. The schedule stays Ready for
 * Student Review until it is processed, as Req 48 requires.
 */
export async function decideRequest(actor, requestId, body) {
  requireStaff(actor);
  const input = bodyFields(body, ['decision', 'responseNote', 'replacementSlotId', 'expectedScheduleVersion']);
  const decision = enumeration(input.decision, ['Approved', 'Rejected'], 'decision');
  const note = optionalNote(input.responseNote);

  if (decision === 'Rejected') {
    return SlotChangeRequest.db.transaction(async session => {
      const { request } = await loadScopedRequest(actor, requestId, session);
      const rejected = await SlotChangeRequest.findOneAndUpdate({ _id: request._id, status: 'Pending' },
        { $set: { status: 'Rejected', responseNote: note, resolvedBy: actor._id, resolvedAt: new Date() } }, { returnDocument: 'after', session });
      if (!rejected) throw resolvedConflict;
      await notifyStudent({ studentId: request.student, event: 'slotDecision', sourceId: request._id, message: `Your slot-change request was rejected.${note ? ' '+note : ''}`, session });
      return { request: present(await populateRequest(SlotChangeRequest.findById(request._id).session(session)).lean()) };
    });
  }

  const replacementSlotId = objectId(input.replacementSlotId);
  if (!Number.isInteger(input.expectedScheduleVersion)) {
    throw new ApiError(400, 'The schedule version you reviewed is required to approve a request.');
  }

  const approvedId = await SlotChangeRequest.db.transaction(async session => {
    const { request, student } = await loadScopedRequest(actor, requestId, session);
    const [schedule, term] = await Promise.all([
      Schedule.findOne({ _id: request.schedule, student: request.student }).session(session),
      AcademicTerm.findById(request.term).select('isCurrent advisingDeadline termEndDate').session(session).lean(),
    ]);
    const blocked = approvalBlock(request, schedule, term);
    if (blocked) throw new ApiError(409, blocked);
    if (id(schedule.term) !== id(request.term)) throw new ApiError(409, 'The schedule belongs to a different term than this request.');
    if (schedule.version !== input.expectedScheduleVersion) {
      throw new ApiError(409, 'The schedule changed after you opened this request. Reload it and review the comparison again.');
    }

    const assigned = findAssignedSlot(schedule, request);
    if (!assigned) throw new ApiError(409, "The student's assigned slot has changed since this request was submitted. Reject it instead.");
    const offering = await CourseOffering.findOne({ _id: assigned.courseOffering, term: request.term }).session(session);
    const current = offering?.slots.id(assigned.slotId);
    const candidate = offering?.slots.id(replacementSlotId);
    if (!offering || !current) throw new ApiError(409, "The course offering for the student's current slot is no longer available.");
    if (!candidate) throw new ApiError(400, 'The selected slot does not belong to this course offering.');

    // Same rules the comparison view showed: seats, clashes, major, publication, slot type and capacity consistency.
    const check = evaluateReplacement({ schedule, assignedSlot: assigned, offering, candidate, student });
    if (!check.eligible) throw new ApiError(409, `This slot cannot be assigned: ${check.reasons.map(reason => reason.message).join(' ')}`);
    if (current.assignedStudentCount < 1) throw new ApiError(409, "The student's current slot has no recorded seat to release. Review the offering capacity.");

    // One conditional update moves the seat. It only matches if BOTH slots still have exactly the counts that were read above.
    const exactly = slot => ({ _id: slot._id, maxCapacity: slot.maxCapacity, assignedStudentCount: slot.assignedStudentCount, remainingCapacity: slot.remainingCapacity });
    const moved = await CourseOffering.updateOne(
      { _id: offering._id, __v: offering.__v, isPublished: true,
        $and: [{ slots: { $elemMatch: exactly(candidate) } }, { slots: { $elemMatch: exactly(current) } }] },
      { $inc: { 'slots.$[next].assignedStudentCount': 1, 'slots.$[next].remainingCapacity': -1,
        'slots.$[prev].assignedStudentCount': -1, 'slots.$[prev].remainingCapacity': 1, __v: 1 } },
      { arrayFilters: [{ 'next._id': candidate._id }, { 'prev._id': current._id }], session });
    if (moved.modifiedCount !== 1) throw new ApiError(409, 'The seat availability changed while you were approving. Reload and review the comparison again.');

    const meeting = { day: candidate.day, startTime: candidate.startTime, endTime: candidate.endTime, room: candidate.room, groupNumber: candidate.groupNumber };
    const set = { 'assignedSlots.$[slot].slotId': candidate._id, 'assignedSlots.$[slot].capacityReserved': true,
      ...Object.fromEntries(Object.entries(meeting).map(([key, value]) => [`assignedSlots.$[slot].${key}`, value])) };
    const unset = {};
    for (const key of ['tutorialNumber', 'major']) {
      if (candidate[key]) set[`assignedSlots.$[slot].${key}`] = candidate[key]; else unset[`assignedSlots.$[slot].${key}`] = '';
    }
    const updated = await Schedule.findOneAndUpdate(
      { _id: schedule._id, status: 'Ready for Student Review', version: schedule.version },
      { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}), $inc: { version: 1 } },
      { arrayFilters: [{ 'slot._id': assigned._id }], returnDocument: 'after', session });
    if (!updated) throw new ApiError(409, 'The schedule changed while you were approving. Reload and try again.');

    const resolved = await SlotChangeRequest.findOneAndUpdate({ _id: request._id, status: 'Pending' }, { $set: {
      status: 'Approved', responseNote: note, resolvedBy: actor._id, resolvedAt: new Date(),
      approvedReplacementSlot: { slotId: candidate._id, ...meeting } } }, { returnDocument: 'after', session });
    if (!resolved) throw resolvedConflict;

    await ActivityLog.create([{
      student: request.student, studentId: student.studentId || id(request.student), action: 'Slot Change Approved',
      scheduleVersion: updated.version, staffMember: actor._id, staffFullName: actor.fullName, staffEmail: actor.email, staffRole: actor.role,
      metadata: { feature: 'Slot change', request: request._id, course: request.course, componentType: request.componentType,
        from: { slotId: assigned.slotId, day: assigned.day, startTime: assigned.startTime, endTime: assigned.endTime, room: assigned.room, groupNumber: assigned.groupNumber },
        to: { slotId: candidate._id, ...meeting } },
    }], { session });
    await notifyStudent({ studentId: request.student, event: 'slotDecision', sourceId: request._id,
      message: `Your slot-change request was approved.${note ? ' '+note : ''}`, session });
    return request._id;
  });
  return { request: await presentById(approvedId) };
}

/* Req 42: a student withdraws their own request. Only a Pending request can be withdrawn; this stays possible after the deadline. */
export async function withdrawRequest(student, requestId) {
  if (!student?._id || student.role !== 'Advising Student') throw new ApiError(403, 'Only advising students can withdraw their slot-change requests.');
  const requestObjectId = objectId(requestId);
  return SlotChangeRequest.db.transaction(async session => {
    const withdrawn = await SlotChangeRequest.findOneAndUpdate({ _id: requestObjectId, student: student._id, status: 'Pending' },
      { $set: { status: 'Withdrawn' } }, { returnDocument: 'after', session });
    if (withdrawn) {
      await notifyAssignedAdvisorOfSlotChange({ request: withdrawn, event: 'withdrawn', session });
      return { request: { id: id(withdrawn), status: withdrawn.status } };
    }

    const existing = await SlotChangeRequest.findOne({ _id: requestObjectId, student: student._id }).select('status').session(session).lean();
    if (!existing) throw new ApiError(404, 'Slot-change request not found.');
    throw new ApiError(409, `Only a pending request can be withdrawn. This one is already ${existing.status.toLowerCase()}.`);
  });
}
