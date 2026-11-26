import mongoose from 'mongoose';
import { notifyStudent } from './studentNotificationService.js';
import SwapRequest from '../models/SwapRequest.js';
import Schedule from '../models/Schedule.js';
import AcademicTerm from '../models/AcademicTerm.js';
import { loadMySchedule } from './studentScheduleViewService.js';
import { findEligibleSwapGroups } from './findEligibleSwapGroupsService.js';
import { registeredCourseCodes } from '../utils/standardScheduleDestinations.js';
import { checkDeadline, deadlineAvailability } from './academicTermService.js';
import { ApiError } from '../utils/ApiError.js';

const id = value => String(value?._id ?? value ?? '');
const exactCodes = (a, b) => a.length === b.length && a.every((code, i) => code === b[i]);
const codeSet = schedule => [...registeredCourseCodes(schedule)].sort();
const group = value => String(value ?? '').trim();
const pendingStatuses = ['Open', 'Saved']; // Saved requests from the previous workflow can still be withdrawn or expire.

function validateProcessedStandard(schedule, termId) {
  if (!schedule || schedule.scheduleType !== 'Standard' || schedule.status !== 'Processed' || id(schedule.term) !== id(termId)) {
    throw new ApiError(409, 'Both students must have processed standard schedules in the same term.');
  }
  const codes = codeSet(schedule);
  if (!codes.length || codes.length !== schedule.selectedCourses?.length) throw new ApiError(409, 'A schedule has missing or duplicate registered course codes.');
  return codes;
}

async function expireOverdue(term, session) {
  if (term?.normalStudentSwapDeadline && new Date() >= new Date(term.normalStudentSwapDeadline)) {
    await SwapRequest.updateMany({ term: term._id, status: { $in: pendingStatuses } }, { $set: { status: 'Expired' } }, { session });
  }
}

function scheduleProjection(schedule) {
  return {
    studyGroup: schedule.studyGroup,
    tutorialNumber: schedule.tutorialNumber || null,
    selectedCourses: (schedule.selectedCourses || []).map(item => ({ courseCode: item.courseCode || item.course?.code, courseName: item.courseName || item.course?.name })),
    assignedSlots: (schedule.assignedSlots || []).map(slot => ({ ...slot, courseCode: slot.course?.code || slot.courseCode, courseName: slot.course?.name || slot.courseName })),
  };
}

async function validateDesiredGroups(userId, currentGroup, desiredGroups) {
  if (desiredGroups.some(value => value === currentGroup)) throw new ApiError(400, 'Your current group cannot be a desired group.');
  const firstPage = await findEligibleSwapGroups(userId, { page: 1, limit: 100 });
  const pageCount = Math.ceil(firstPage.total / firstPage.limit);
  const otherPages = await Promise.all(Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) => findEligibleSwapGroups(userId, { page: index + 2, limit: 100 })));
  const eligible = new Set([firstPage, ...otherPages].flatMap(page => page.items.map(item => group(item.studyGroup)).filter(value => value && value !== currentGroup)));
  if (desiredGroups.some(value => !eligible.has(value))) throw new ApiError(400, 'One or more desired groups are no longer eligible. Refresh the available groups and try again.');
}

function requestSummary(request) {
  const { status, requesterGroup, desiredGroups, createdAt } = request;
  return { id: id(request), status, requesterGroup, desiredGroups, createdAt };
}

async function lockRequestSchedule(userId, term, schedule, session) {
  const liveTerm = await AcademicTerm.findOne({ _id: term._id, isCurrent: true }).session(session);
  checkDeadline(liveTerm, 'swap');
  const liveSchedule = await Schedule.findOne({ _id: schedule._id, student: userId, term: term._id })
    .populate('selectedCourses.course', 'code').session(session);
  const liveCodes = validateProcessedStandard(liveSchedule, term._id);
  if (liveSchedule.version !== schedule.version || group(liveSchedule.studyGroup) !== group(schedule.studyGroup)
    || !exactCodes(liveCodes, codeSet(schedule))) {
    throw new ApiError(409, 'Your processed schedule changed. Refresh and try again.');
  }
  await Schedule.updateOne({ _id: liveSchedule._id }, { $inc: { __v: 1 } }, { session, timestamps: false });
}

function notifyRequestOpened(userId, request, session) {
  return notifyStudent({ studentId: userId, event: 'swapOpen', sourceId: request._id, message: 'Your group-based schedule swap request is open.', session });
}

export async function createSwapRequest(userId, body) {
  if (body?.activate === false) throw new ApiError(400, 'Swap requests become active on submission. Refresh the page and submit again.');
  const { schedule, term } = await loadMySchedule({ _id: userId, role: 'Normal Student' });
  if (!schedule || schedule.scheduleType !== 'Standard' || schedule.status !== 'Processed') throw new ApiError(409, 'Only a processed standard schedule can submit a whole-schedule swap request.');
  checkDeadline(term, 'swap');
  const currentGroup = group(schedule.studyGroup);
  if (!currentGroup) throw new ApiError(409, 'Your current schedule has no group number.');
  const requested = body?.desiredGroups;
  if (!Array.isArray(requested) || requested.length === 0 || requested.some(value => typeof value !== 'string' || !group(value))) {
    throw new ApiError(400, 'Select one or more desired groups.');
  }
  const desiredGroups = [...new Set(requested.map(group))];
  await validateDesiredGroups(userId, currentGroup, desiredGroups);
  const codes = codeSet(schedule);
  if (!codes.length || codes.length !== schedule.selectedCourses.length) throw new ApiError(409, 'Your schedule has missing or duplicate course codes. Contact your coordinator.');
  try {
    return await SwapRequest.db.transaction(async session => {
      await lockRequestSchedule(userId, term, schedule, session);
      const [request] = await SwapRequest.create([{ requesterStudent: userId, term: term._id, requesterGroup: currentGroup,
        requesterSchedule: schedule._id, requesterCourseCodes: codes, desiredGroups, status: 'Open' }], { session });
      await notifyRequestOpened(userId, request, session);
      return requestSummary(request);
    });
  } catch (error) {
    if (error?.code === 11000) throw new ApiError(409, 'You already have an open whole-schedule swap request. Withdraw it before submitting another.');
    throw error;
  }
}

export async function listEligibleSwapRequests(userId) {
  const { schedule, term } = await loadMySchedule({ _id: userId, role: 'Normal Student' });
  if (!schedule || schedule.scheduleType !== 'Standard' || schedule.status !== 'Processed') throw new ApiError(409, 'A processed standard schedule is required to view swap requests.');
  await expireOverdue(term);
  const publicTerm = { id: id(term), name: term.name, academicYear: term.academicYear, season: term.season };
  if (!deadlineAvailability(term, 'swap').allowed) return { term: publicTerm, items: [] };
  const viewerCodes = validateProcessedStandard(schedule, term._id);
  const requests = await SwapRequest.find({ term: term._id, status: 'Open', requesterStudent: { $ne: userId }, desiredGroups: group(schedule.studyGroup) })
    .populate({ path: 'requesterSchedule', populate: [{ path: 'selectedCourses.course', select: 'code name' }, { path: 'assignedSlots.course', select: 'code name' }] }).sort({ createdAt: 1 }).lean();
  const items = requests.filter(request => request.requesterSchedule
    && id(request.requesterSchedule.student) === id(request.requesterStudent)
    && id(request.requesterSchedule.term) === id(term._id)
    && validateScheduleSilently(request.requesterSchedule, term._id, viewerCodes, request, schedule.studyGroup))
    .map(request => ({ id: id(request), requesterGroup: request.requesterGroup, desiredGroups: request.desiredGroups,
      createdAt: request.createdAt, schedule: scheduleProjection(request.requesterSchedule) }));
  return { term: publicTerm, items };
}

function validateScheduleSilently(other, termId, viewerCodes, request, viewerGroup) {
  if (other.scheduleType !== 'Standard' || other.status !== 'Processed' || id(other.term) !== id(termId)
    || id(request.requesterSchedule) !== id(other._id) || !request.desiredGroups.includes(group(viewerGroup))
    || group(request.requesterGroup) !== group(other.studyGroup)) return false;
  const codes = codeSet(other);
  return codes.length > 0 && codes.length === other.selectedCourses?.length && exactCodes(codes, viewerCodes)
    && exactCodes([...request.requesterCourseCodes].sort(), codes);
}

export async function listMySwapRequests(userId) {
  const term = await AcademicTerm.findOne({ isCurrent: true }).select('_id name academicYear season normalStudentSwapDeadline').lean();
  if (!term) return { items: [] };
  await expireOverdue(term);
  const requests = await SwapRequest.find({ term: term._id, $or: [{ requesterStudent: userId }, { responderStudent: userId }] })
    .sort({ updatedAt: -1 }).lean();
  return { items: requests.map(request => ({ id: id(request), status: request.status, requesterGroup: request.requesterGroup,
    responderGroup: request.responderGroup, desiredGroups: request.desiredGroups, createdAt: request.createdAt,
    updatedAt: request.updatedAt, completedAt: request.completedAt, withdrawnAt: request.withdrawnAt,
    role: id(request.requesterStudent) === id(userId) ? 'requester' : 'responder',
    myGroup: id(request.requesterStudent) === id(userId) ? request.requesterGroup : request.responderGroup,
    otherGroup: id(request.requesterStudent) === id(userId) ? request.responderGroup : request.requesterGroup,
  })) };
}

export async function completeSwapRequest(userId, requestId) {
  if (!mongoose.isValidObjectId(requestId)) throw new ApiError(400, 'Invalid swap request id.');
  return SwapRequest.db.transaction(async session => {
    const term = await AcademicTerm.findOne({ isCurrent: true }).session(session).lean();
    if (!term) throw new ApiError(409, 'There is no current academic term.');
    checkDeadline(term, 'swap');
    const request = await SwapRequest.findOne({ _id: requestId, term: term._id, status: 'Open', requesterStudent: { $ne: userId }, desiredGroups: { $exists: true } }).session(session).lean();
    if (!request) throw new ApiError(409, 'This swap request is no longer open.');
    const requester = await Schedule.findOne({ _id: request.requesterSchedule, student: request.requesterStudent, term: term._id })
      .populate('selectedCourses.course', 'code').session(session).lean();
    const responder = await Schedule.findOne({ student: userId, term: term._id })
      .populate('selectedCourses.course', 'code').session(session).lean();
    const requestCodes = validateProcessedStandard(requester, term._id);
    const responderCodes = validateProcessedStandard(responder, term._id);
    if (!exactCodes(requestCodes, responderCodes) || !exactCodes(requestCodes, [...request.requesterCourseCodes].sort())) throw new ApiError(409, 'The schedules no longer have the same registered courses.');
    if (!request.desiredGroups.includes(group(responder.studyGroup))) throw new ApiError(409, 'Your current group is not one of this request’s desired groups.');
    if (group(request.requesterGroup) !== group(requester.studyGroup)) throw new ApiError(409, 'The requester’s current group changed.');
    const withdrawnAt = new Date();
    // Both students are leaving the groups their other requests were saved for.
    await SwapRequest.updateMany({ _id: { $ne: request._id }, requesterStudent: { $in: [request.requesterStudent, userId] },
      term: term._id, status: { $in: pendingStatuses } },
      { $set: { status: 'Withdrawn', withdrawnAt, updatedAt: withdrawnAt } }, { session, timestamps: false });
    const completedAt = new Date(Math.max(Date.now(), +withdrawnAt + 1));
    const changed = await SwapRequest.updateOne({ _id: request._id, status: 'Open', term: term._id, requesterSchedule: requester._id },
      { $set: { status: 'Completed', responderStudent: userId, responderGroup: group(responder.studyGroup), completedAt, updatedAt: completedAt } },
      { session, timestamps: false });
    if (changed.modifiedCount !== 1) throw new ApiError(409, 'This swap request has already been completed or withdrawn.');
    const requesterUpdate = await Schedule.updateOne({ _id: requester._id, status: 'Processed', version: requester.version },
      { $set: { studyGroup: responder.studyGroup, tutorialNumber: responder.tutorialNumber, assignedSlots: responder.assignedSlots }, $inc: { version: 1 } }, { session });
    const responderUpdate = await Schedule.updateOne({ _id: responder._id, status: 'Processed', version: responder.version },
      { $set: { studyGroup: requester.studyGroup, tutorialNumber: requester.tutorialNumber, assignedSlots: requester.assignedSlots }, $inc: { version: 1 } }, { session });
    if (requesterUpdate.modifiedCount !== 1 || responderUpdate.modifiedCount !== 1) throw new ApiError(409, 'A schedule changed during the swap. No changes were applied.');
    for (const studentId of [request.requesterStudent, userId]) await notifyStudent({ studentId, event: 'swapCompleted', sourceId: request._id,
      message: 'Your whole-schedule group swap is complete. Your updated schedule is available.', session });
    return { id: id(request._id), status: 'Completed', myGroup: group(request.requesterGroup), otherGroup: group(responder.studyGroup), completedAt };
  });
}

export async function withdrawSwapRequest(userId, requestId) {
  if (!mongoose.isValidObjectId(requestId)) throw new ApiError(400, 'Invalid swap request id.');
  const result = await SwapRequest.db.transaction(async session => {
    const request = await SwapRequest.findOne({ _id: requestId, requesterStudent: userId, status: { $in: pendingStatuses } }).session(session);
    if (!request) throw new ApiError(409, 'Only your own saved or active swap request can be withdrawn.');
    const term = await AcademicTerm.findById(request.term).session(session);
    const expired = !term || new Date() >= new Date(term.normalStudentSwapDeadline);
    request.status = expired ? 'Expired' : 'Withdrawn';
    if (!expired) request.withdrawnAt = new Date();
    await request.save({ session });
    return { id: id(request), status: request.status, withdrawnAt: request.withdrawnAt };
  });
  // Commit expiration before returning the conflict to the caller.
  if (result.status === 'Expired') throw new ApiError(409, 'This swap request has expired and cannot be withdrawn.');
  return result;
}
