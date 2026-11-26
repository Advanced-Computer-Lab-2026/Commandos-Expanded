import mongoose from 'mongoose';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import User from '../models/User.js';
import { notifyCoordinators } from './coordinatorNotificationService.js';
import { notifyStudent } from './studentNotificationService.js';
import { chooseSettlement, payMyRequest } from './extraHoursSettlementService.js';
import { assessExtraHours, assertExtraHoursEligible, extraHoursErrorMessage, lockExtraHoursStudent } from './extraHoursEligibilityService.js';
import { ApiError } from '../utils/ApiError.js';
import { cents, requireActor, referenceId as id, validateId } from '../utils/advisingRules.js';
import { extraHoursHistory } from './extraHoursHistoryService.js';

const staff = ['Advisor', 'Coordinator', 'Administrator'];
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const populateRequest = query => query.populate('student', 'fullName studentId academicStanding currentSemester')
  .populate('advisor', 'fullName email').populate('reviewedBy', 'fullName');

function validateCourses(courses) {
  if (!Array.isArray(courses) || !courses.length || courses.length > 100) throw new ApiError(400, 'Select at least one course for the extra-hours request.');
  for (const row of courses) {
    validateId(id(row?.courseId ?? row?.course));
    if (row.isRepeated !== undefined && typeof row.isRepeated !== 'boolean') throw new ApiError(400, 'Repeat selection must be true or false.');
  }
}

async function assessRequest(request, session = null) {
  const result = await assessExtraHours({ studentId: id(request.student), termId: id(request.term),
    courses: request.requestedCourses, excludeRequestId: request._id, session });
  const quoteMatches = result.items.length === request.requestedCourses.length
    && result.assessment.requestedHours === request.totalRequestedHours && cents(result.assessment.totalCost) === cents(request.totalCost)
    && request.requestedCourses.every(row => result.items.some(item => id(item.course) === id(row.course)
      && item.creditHours === row.creditHours && item.extraCreditHours === (row.extraCreditHours ?? row.creditHours) && item.pricePerHour === row.pricePerHour && cents(item.subtotal) === cents(row.subtotal)));
  result.assessment.checks.push({ key: 'quotedCost', label: 'Quoted hours and itemized cost', passed: quoteMatches,
    message: quoteMatches ? 'Quoted hours and charges match current catalogue and repeat-course pricing.'
      : 'Requested hours or pricing changed. Reject this request and submit a new request with current itemized costs.' });
  result.assessment.eligible = result.assessment.checks.every(check => check.passed);
  return result;
}

function requestInput(body = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'Invalid extra-hours request.');
  if (body.plannedSemesterLoad !== undefined || body.plannedOrdinaryHours !== undefined) {
    throw new ApiError(400, 'The registered courses determine the actual load. A client-supplied planned load is not supported.');
  }
  return body;
}

export async function createRequest(actor, body) {
  const { studentId, termId, courses } = requestInput(body);
  requireActor(actor, ['Advisor']); validateId(studentId); validateId(termId); validateCourses(courses);
  return mongoose.connection.transaction(async session => {
    const { student, items, assessment } = await assessExtraHours({ studentId, termId, courses, session });
    if (id(student.assignedAdvisor) !== id(actor)) throw new ApiError(403, 'You can only request extra hours for a student assigned to you.');
    assertExtraHoursEligible(assessment);
    await lockExtraHoursStudent(student, session);
    const [request] = await ExtraHoursRequest.create([{
      student: studentId, advisor: actor._id, term: termId, requestedCourses: items,
      totalRequestedHours: assessment.requestedHours, totalCost: assessment.totalCost,
      plannedOrdinaryHours: assessment.plannedOrdinaryHours, plannedSemesterLoad: assessment.projectedTotalHours,
      coordinatorDecision: 'Pending', settlementStatus: 'Awaiting Coordinator Approval', eligibilitySnapshot: assessment,
    }], { session });
    await notifyCoordinators({ type: 'extraHours', requestId: request._id, studentId,
      actionLink: '/coordinator/extra-hours-requests', session });
    return request;
  });
}

export async function previewRequest(actor, body) {
  const { studentId, termId, courses } = requestInput(body);
  requireActor(actor, ['Advisor']); validateId(studentId); validateId(termId); validateCourses(courses);
  const { student, items, assessment } = await assessExtraHours({ studentId, termId, courses });
  if (id(student.assignedAdvisor) !== id(actor)) throw new ApiError(403, 'You can only request extra hours for a student assigned to you.');
  return { eligible: assessment.eligible, message: extraHoursErrorMessage(assessment), quote: { plannedOrdinaryHours: assessment.plannedOrdinaryHours, plannedSemesterLoad: assessment.plannedSemesterLoad,
      standardAllowance: assessment.standardAllowance, registeredHours:assessment.registeredHours, reservedHours:assessment.reservedHours, projectedTotalHours:assessment.projectedTotalHours,
      maxAllowed:assessment.maxAllowed, bachelorProject:assessment.bachelorProject, selectedCourseHours:assessment.selectedCourseHours, extraHours: assessment.requestedHours, totalCost: assessment.totalCost, courses: items } };
}

export async function requestFilterOptions(actor) {
  requireActor(actor, staff);
  const advisors = await User.find({ role: 'Advisor' }).select('_id fullName email').sort({ fullName: 1, _id: 1 }).lean();
  return { advisors, decisions: ExtraHoursRequest.schema.path('coordinatorDecision').enumValues,
    settlementOptions: ExtraHoursRequest.schema.path('settlementOption').enumValues,
    settlementStatuses: ExtraHoursRequest.schema.path('settlementStatus').enumValues };
}

export async function listRequests(actor, filters = {}) {
  requireActor(actor, [...staff, 'Advising Student']);
  if (Object.keys(filters).some(key => !['studentId', 'advisorId', 'decision', 'settlementOption', 'settlementStatus'].includes(key))) {
    throw new ApiError(400, 'Unsupported extra-hours request filter.');
  }
  const query = {};
  if (actor.role === 'Advising Student') {
    query.student = actor._id;
  } else {
    if (actor.role === 'Advisor') query.advisor = actor._id;
    if (filters.studentId !== undefined && typeof filters.studentId !== 'string') throw new ApiError(400, 'Invalid student ID search.');
    const studentSearch = String(filters.studentId ?? '').trim();
    if (studentSearch.length > 120) throw new ApiError(400, 'Student ID search is too long.');
    if (studentSearch) {
      const students = await User.find({ studentId: { $regex: `^${escapeRegex(studentSearch)}`, $options: 'i' } }).select('_id').lean();
      const studentIds = students.map(student => student._id);
      if (mongoose.isValidObjectId(studentSearch)) studentIds.push(studentSearch);
      query.student = { $in: studentIds };
    }
    const advisorIds = filterValues(filters.advisorId, 'advisorId');
    if (advisorIds.length) {
      advisorIds.forEach(advisorId => validateId(advisorId));
      if (actor.role === 'Advisor' && advisorIds.some(advisorId => advisorId !== id(actor))) throw new ApiError(403, 'You can only view your own extra-hours requests.');
      query.advisor = { $in: advisorIds };
    }
    for (const [parameter, field] of [['decision', 'coordinatorDecision'], ['settlementOption', 'settlementOption'], ['settlementStatus', 'settlementStatus']]) {
      const values = filterValues(filters[parameter], parameter);
      if (!values.length) continue;
      if (values.some(value => !ExtraHoursRequest.schema.path(field).enumValues.includes(value))) throw new ApiError(400, `Invalid ${parameter} filter.`);
      query[field] = { $in: values };
    }
  }
  return populateRequest(ExtraHoursRequest.find(query)).sort({ createdAt: -1, _id: -1 });
}

function filterValues(value, parameter) {
  if (value === undefined || value === '') return [];
  const values = Array.isArray(value) ? value : [value];
  if (values.length > 100 || values.some(item => typeof item !== 'string' || !item)) throw new ApiError(400, `Invalid ${parameter} filter.`);
  return [...new Set(values)];
}

export async function getRequestDetails(actor, requestId) {
  requireActor(actor, [...staff, 'Advising Student']); validateId(requestId);
  const scope = actor.role === 'Advisor' ? { advisor: actor._id }
    : actor.role === 'Advising Student' ? { student: actor._id } : {};
  const request = await populateRequest(ExtraHoursRequest.findOne({ _id: requestId, ...scope })).lean();
  if (!request) throw new ApiError(404, 'Extra-hours request not found.');
  const eligibility = request.coordinatorDecision === 'Pending' ? (await assessRequest(request)).assessment : request.eligibilitySnapshot;
  return { ...request, eligibility: eligibility || null, history: await extraHoursHistory(request) };
}

export async function decideRequest(actor, requestId, { decision, note }) {
  requireActor(actor, ['Coordinator']); validateId(requestId);
  if (!['Approved', 'Rejected'].includes(decision)) throw new ApiError(400, 'Choose Approved or Rejected.');
  if (typeof note !== 'string' || !note.trim() || note.trim().length > 1000) throw new ApiError(400, 'Enter a response note of 1 to 1000 characters.');
  return mongoose.connection.transaction(async session => {
    const request = await ExtraHoursRequest.findById(requestId).session(session);
    if (!request) throw new ApiError(404, 'Request not found.');
    if (request.coordinatorDecision !== 'Pending') throw new ApiError(400, 'Only pending requests can be adjudicated.');
    if (decision === 'Approved') {
      const { student, assessment } = await assessRequest(request, session);
      assertExtraHoursEligible(assessment, 409);
      await lockExtraHoursStudent(student, session);
      request.eligibilitySnapshot = assessment;
    }
    request.coordinatorDecision = decision; request.coordinatorResponseNote = note.trim();
    request.reviewedBy = actor._id; request.reviewedAt = new Date();
    request.settlementStatus = decision === 'Approved' ? 'Awaiting Payment Choice' : 'Cancelled';
    await request.save({ session });
    await notifyStudent({ studentId: request.student, event: 'extraHours', sourceId: request._id,
      message: `Your extra-hours request was ${decision.toLowerCase()}. ${note.trim()}`, session });
    return request;
  });
}

export async function withdrawRequest(actor, requestId) {
  requireActor(actor, ['Advisor']); validateId(requestId);
  return mongoose.connection.transaction(async session => {
    const request = await ExtraHoursRequest.findById(requestId).session(session);
    if (!request) throw new ApiError(404, 'Request not found.');
    if (id(request.advisor) !== id(actor)) throw new ApiError(403, 'Only the requesting advisor can withdraw this request.');
    if (request.coordinatorDecision !== 'Pending' || request.settlementStatus !== 'Awaiting Coordinator Approval') throw new ApiError(400, 'Approved or rejected requests cannot be withdrawn.');
    request.coordinatorDecision = 'Rejected'; request.coordinatorResponseNote = 'Withdrawn by requesting Advisor.';
    request.settlementStatus = 'Cancelled'; return request.save({ session });
  });
}

export async function settlePayment(actor, requestId, { option }) {
  requireActor(actor, ['Advising Student']);
  if (option === 'Deferred Installment') return chooseSettlement(actor, requestId, { choice: 'Defer' });
  if (option === 'Wallet') {
    await chooseSettlement(actor, requestId, { choice: 'Pay Now' });
    return (await payMyRequest(actor, requestId, { method: 'Wallet' })).request;
  }
  throw new ApiError(400, 'Use Wallet or Deferred Installment. Gateway payments require the financial checkout flow.');
}
