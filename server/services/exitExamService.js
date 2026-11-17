import User from '../models/User.js';
import { notifyStudent } from './studentNotificationService.js';
import { notifyCoordinators } from './coordinatorNotificationService.js';
import Course from '../models/Course.js';
import ExitExamRequest from '../models/ExitExamRequest.js';
import { getExitExamEligibility } from './graduationPlanService.js';
import { requireActor, validateId, referenceId as id } from '../utils/advisingRules.js';
import { ApiError } from '../utils/ApiError.js';

/* Req 109 writes the existing shared approval fields consumed by 103/107.
 * Req 115 can read these same records scoped to student=authenticated user id;
 * private graduation drafts are never returned by exit-exam endpoints.
 * Req 120 notifications are written inside the request transaction.
 */
export async function getRequestContext(actor, studentId) {
  requireActor(actor, ['Advisor', 'Coordinator']);
  return getExitExamEligibility(actor, studentId);
}

function fields(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !allowed.includes(key))) {
    throw new ApiError(400, 'Invalid exit-exam request fields.');
  }
}
function note(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.length > 2000) throw new ApiError(400, `${label} is required and must be at most 2000 characters.`);
  return value.trim();
}

export async function createExitExamRequest(actor, body) {
  requireActor(actor, ['Advisor']);
  fields(body, ['studentId', 'courseId', 'reasonWhyCannotBeRepeated']);
  validateId(body.studentId); validateId(body.courseId);
  const reason = note(body.reasonWhyCannotBeRepeated, 'An explanation of why the course cannot be repeated');
  return ExitExamRequest.db.transaction(async session => {
    // All creation/decision paths lock the same student, serializing duplicates
    // even across advisors without introducing a conflicting model/index.
    const lock = await User.updateOne({ _id: body.studentId, role: 'Advising Student' }, { $inc: { __v: 1 } }, { session });
    if (!lock.matchedCount) throw new ApiError(404, 'Advising student not found.');
    const eligibility = await getExitExamEligibility(actor, body.studentId);
    if (!eligibility.eligible || eligibility.course?.id !== body.courseId) throw new ApiError(409, eligibility.reason);
    const exists = await ExitExamRequest.exists({ student: body.studentId, course: body.courseId, status: 'Pending' }).session(session);
    if (exists) throw new ApiError(409, 'A pending exit-exam request already exists for this course. Wait for its decision before requesting again.');
    const [request] = await ExitExamRequest.create([{ student: body.studentId, advisor: actor._id, course: body.courseId,
      reasonWhyCannotBeRepeated: reason, status: 'Pending' }], { session });
    await notifyCoordinators({ type: 'exitExam', requestId: request._id, studentId: body.studentId, session });
    return { request };
  });
}

export async function listExitExamRequests(actor, query = {}) {
  requireActor(actor, ['Advisor', 'Coordinator']);
  const filter = actor.role === 'Advisor' ? { advisor: actor._id } : {};
  if (query.studentId !== undefined) { validateId(query.studentId); filter.student = query.studentId; }
  if (query.status !== undefined) {
    if (!['Pending', 'Approved', 'Rejected'].includes(query.status)) throw new ApiError(400, 'Invalid request status.');
    filter.status = query.status;
  }
  return requestPage(filter, query);
}

// Req 115: independent of schedule readiness or graduation-plan acceptance.
// The authenticated student id always owns the filter; query identities cannot
// select someone else's request. Uses the same fields written by 108/109.
export async function listMyExitExamRequests(actor, query = {}) {
  requireActor(actor, ['Advising Student']);
  return requestPage({ student: actor._id }, query);
}

async function requestPage(filter, query) {
  const page = query.page === undefined ? 1 : Number(query.page);
  if ((query.page !== undefined && (typeof query.page !== 'string' || !/^[1-9]\d*$/.test(query.page)))
    || !Number.isSafeInteger(page) || !Number.isSafeInteger((page - 1) * 20)) throw new ApiError(400, 'Invalid page.');
  const [items, total] = await Promise.all([
    ExitExamRequest.find(filter).select('student advisor course reasonWhyCannotBeRepeated status coordinatorResponseNote reviewedBy reviewedAt createdAt updatedAt')
      .populate({ path: 'student', model: User, select: 'fullName studentId' })
      .populate({ path: 'advisor', model: User, select: 'fullName email' })
      .populate({ path: 'course', model: Course, select: 'code name' })
      .populate({ path: 'reviewedBy', model: User, select: 'fullName' })
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 20).limit(20).lean(),
    ExitExamRequest.countDocuments(filter),
  ]);
  return { items, total, page, limit: 20 };
}

export async function decideExitExamRequest(actor, requestId, body) {
  requireActor(actor, ['Coordinator']); validateId(requestId);
  fields(body, ['decision', 'note', 'updatedAt']);
  if (!['Approved', 'Rejected'].includes(body.decision)) throw new ApiError(400, 'Choose Approved or Rejected.');
  const response = note(body.note, 'A coordinator response note');
  if (typeof body.updatedAt !== 'string' || !Number.isFinite(new Date(body.updatedAt).getTime())) throw new ApiError(400, 'A valid request revision is required.');
  return ExitExamRequest.db.transaction(async session => {
    const request = await ExitExamRequest.findById(requestId).session(session).lean();
    if (!request) throw new ApiError(404, 'Exit-exam request not found.');
    if (request.status !== 'Pending' || new Date(request.updatedAt).getTime() !== new Date(body.updatedAt).getTime()) {
      throw new ApiError(409, 'The request changed or has already been decided. Refresh before deciding.');
    }
    await User.updateOne({ _id: request.student }, { $inc: { __v: 1 } }, { session });
    if (body.decision === 'Approved') {
      const eligibility = await getExitExamEligibility(actor, id(request.student));
      if (!eligibility.eligible || eligibility.course?.id !== id(request.course)) throw new ApiError(409, `Approval is no longer allowed. ${eligibility.reason}`);
    }
    const updated = await ExitExamRequest.findOneAndUpdate({ _id: requestId, status: 'Pending', updatedAt: request.updatedAt },
      { $set: { status: body.decision, coordinatorResponseNote: response, reviewedBy: actor._id, reviewedAt: new Date() } },
      { session, returnDocument: 'after', runValidators: true });
    if (!updated) throw new ApiError(409, 'This request has already changed. Refresh before deciding.');
    await notifyStudent({ studentId: request.student, event: 'exitExam', sourceId: request._id,
      message: `Your exit-exam request was ${body.decision.toLowerCase()}. ${response}`, session });
    return { request: updated };
  });
}
