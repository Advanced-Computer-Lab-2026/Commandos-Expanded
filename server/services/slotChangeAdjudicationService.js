import SlotChangeRequest from '../models/SlotChangeRequest.js';
import Schedule from '../models/Schedule.js';
import User from '../models/User.js';
import Course from '../models/Course.js';
import { ApiError } from '../utils/ApiError.js';
import { enumeration, objectId, pagination, searchText } from '../utils/adminValidation.js';

export const REQUEST_STATUSES = ['Pending', 'Approved', 'Rejected', 'Withdrawn'];

const STAFF_ROLES = ['Advisor', 'Coordinator'];
const DAY_MS = 24 * 60 * 60 * 1000;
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

// Same UTC day boundaries as the schedule audit history, so date filters behave consistently across the app.
function dayBoundary(value, label, endOfDay = false) {
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new ApiError(400, `Invalid ${label}.`);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new ApiError(400, `Invalid ${label}.`);
  return endOfDay ? new Date(date.getTime() + DAY_MS - 1) : date;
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

  const from = dayBoundary(query.submittedFrom, 'start date');
  const to = dayBoundary(query.submittedTo, 'end date', true);
  if (from && to && from > to) throw new ApiError(400, 'Start date must be on or before end date.');
  if (from || to) clauses.push({ createdAt: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } });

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

/* Req 46: the full details of one request selected from the list. */
export async function getRequestDetails(actor, requestId) {
  const { request } = await loadScopedRequest(actor, requestId);
  const [record, schedule] = await Promise.all([
    populateRequest(SlotChangeRequest.findById(request._id)).lean(),
    Schedule.findById(request.schedule).select('status version scheduleType').lean(),
  ]);
  return {
    request: present(record),
    schedule: schedule ? { id: id(schedule), status: schedule.status, version: schedule.version, scheduleType: schedule.scheduleType } : null,
  };
}
