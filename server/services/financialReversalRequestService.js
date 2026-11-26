import FinancialReversalRequest from '../models/FinancialReversalRequest.js';
import FinancialRecord from '../models/FinancialRecord.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import User from '../models/User.js';
import { financialReversalAvailability, reverseStaffFinancialRecord, staffFinancialRoles } from './extraHoursReversalService.js';
import { notifyCoordinators } from './coordinatorNotificationService.js';
import { notifyStudent } from './studentNotificationService.js';
import { ApiError } from '../utils/ApiError.js';
import { requireActor, referenceId as id, validateId, extraHoursStudentRoles } from '../utils/advisingRules.js';

const text = value => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 500) throw new ApiError(400, 'Enter a reason or response of 1 to 500 characters.');
  return value.trim();
};
export async function requestFinancialReversal(actor, recordId, body) {
  requireActor(actor, extraHoursStudentRoles); validateId(recordId); const reason = text(body?.reason);
  return FinancialRecord.db.transaction(async session => {
    const record = await FinancialRecord.findOne({ _id: recordId, student: actor._id }).session(session);
    if (!record) throw new ApiError(404, 'Financial record not found.');
    const availability = await financialReversalAvailability(record, session);
    if (!availability.action) throw new ApiError(409, availability.blocked);
    if (await FinancialReversalRequest.exists({ financialRecord: recordId, status: 'Pending' }).session(session)) throw new ApiError(409, 'This financial record already has a pending reversal request.');
    const extra = await ExtraHoursRequest.findById(record.request).select('term').session(session);
    // Share the lifecycle student lock so a concurrent processing transaction
    // retries and sees the pending reversal rather than missing a new request.
    const studentLock = await User.updateOne({ _id: actor._id, role: actor.role, isActive: true }, { $inc: { __v: 1 } }, { session, timestamps: false });
    if (!studentLock.matchedCount) throw new ApiError(409, 'The student account changed. Refresh and retry.');
    await FinancialRecord.updateOne({ _id: recordId }, { $inc: { __v: 1 } }, { session, timestamps: false });
    const [request] = await FinancialReversalRequest.create([{ student: actor._id, financialRecord: recordId,
      request: record.request, term: extra.term, reason }], { session });
    await notifyCoordinators({ type: 'financialReversal', requestId: request._id, studentId: actor._id,
      actionLink: '/coordinator/extra-hours-requests/financial-records', session });
    return request;
  });
}
export async function listFinancialReversalRequests(actor) {
  requireActor(actor, [...staffFinancialRoles, ...extraHoursStudentRoles]);
  return FinancialReversalRequest.find(extraHoursStudentRoles.includes(actor.role) ? { student: actor._id } : {})
    .populate('student', 'fullName studentId').populate('financialRecord', 'amount recordType status')
    .populate('reviewedBy', 'fullName').sort({ createdAt: -1, _id: -1 }).lean();
}
export async function decideFinancialReversalRequest(actor, requestId, body) {
  requireActor(actor, staffFinancialRoles); validateId(requestId); const note = text(body?.note);
  if (!['Approved', 'Rejected'].includes(body?.decision)) throw new ApiError(400, 'Choose Approved or Rejected.');
  return FinancialReversalRequest.db.transaction(async session => {
    const request = await FinancialReversalRequest.findById(requestId).session(session);
    if (!request) throw new ApiError(404, 'Reversal request not found.');
    if (request.status !== 'Pending') throw new ApiError(409, 'This reversal request has already been decided.');
    if (body.decision === 'Approved') {
      await reverseStaffFinancialRecord(actor, id(request.financialRecord), { reason: note }, { session });
    } else await notifyStudent({ studentId: request.student, event: 'financialReversal', sourceId: request._id, session,
      message: `Your financial-reversal request was rejected. ${note}` });
    request.status = body.decision; request.responseNote = note; request.reviewedBy = actor._id; request.reviewedAt = new Date();
    await request.save({ session }); return request;
  });
}
