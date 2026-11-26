import { cancelDeferredCharge } from './universityInstallmentService.js';
import FinancialRecord from '../models/FinancialRecord.js';
import FinancialReversalRequest from '../models/FinancialReversalRequest.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import Schedule from '../models/Schedule.js';
import User from '../models/User.js';
import ActivityLog from '../models/ActivityLog.js';
import CourseOffering from '../models/CourseOffering.js';
import AcademicTerm from '../models/AcademicTerm.js';
import { ApiError } from '../utils/ApiError.js';
import { referenceId, requireActor, validateId } from '../utils/advisingRules.js';
import { creditAllowance } from './bachelorProjectService.js';
import { checkDeadline } from './academicTermService.js';
import { notifyStudent } from './studentNotificationService.js';

export const staffFinancialRoles = ['Coordinator', 'Administrator'];
export const simulatedPaymentMethod = 'Simulated test-card checkout';
const cents = value => Math.round(value * 100);
const roundHours = value => Math.round(value * 1e6) / 1e6;

async function reversalContext(record, session = null) {
  const paid = record.recordType === 'Payment Receipt' && record.status === 'Completed'
    && ['Wallet', 'Payment Gateway'].includes(record.settlementOption);
  const deferred = record.recordType === 'Deferred-Payment Confirmation'
    && record.status === 'Deferred' && record.settlementOption === 'Deferred Installment';
  const simulated = paid && record.paymentMethod === simulatedPaymentMethod;
  if (record.reversedAt || (!paid && !deferred)) return { blocked: 'This record is not an unreversed payment or unpaid deferred charge.' };

  const request = await ExtraHoursRequest.findOne({ _id: referenceId(record.request) || null, student: referenceId(record.student) || null }).session(session);
  if (!request || request.coordinatorDecision !== 'Approved'
    || ![paid ? 'Paid' : 'Deferred to Next Installment', 'Cancelled'].includes(request.settlementStatus)
    || request.settlementOption !== record.settlementOption) {
    return { blocked: 'The linked request is not eligible for cancellation and reversal.' };
  }
  if (!Number.isFinite(record.amount) || !Number.isSafeInteger(cents(record.amount))
    || cents(record.amount) <= 0 || cents(record.amount) !== cents(request.totalCost)) {
    return { blocked: 'The charge amount does not match the linked request.' };
  }
  const schedule = await Schedule.findOne({ student: request.student, term: request.term,
    $or: [{ scheduleType: 'Advising' }, { scheduleType: 'Standard', 'selectedCourses.isBachelorProject': true }] }).session(session);
  if (!schedule || !['Draft', 'Ready for Student Review'].includes(schedule.status) || schedule.processedAt || schedule.processedBy
    || schedule.reopeningReason || await ActivityLog.exists({
      student: request.student, action: 'Schedule Processed', $or: [
        { 'metadata.schedule': schedule._id }, { 'metadata.term': request.term },
      ],
    }).session(session)) {
    return { blocked: 'Reversal requires a schedule that has not been processed.' };
  }
  if (await FinancialRecord.exists({ request: request._id, recordType: { $in: ['Refund', 'Charge Cancellation'] } }).session(session)) {
    return { blocked: 'This request already has a reversal record.' };
  }
  const term = await AcademicTerm.findById(request.term).session(session);
  if (!term) return { blocked: 'The request term is no longer available.' };
  if (request.isHoursActivated) {
    try { checkDeadline(term, 'advising'); }
    catch (error) {
      if (error instanceof ApiError) return { blocked: error.message };
      throw error;
    }
  }
  return { action: simulated ? 'cancel-sandbox' : paid ? 'refund' : 'cancel', request, schedule, term };
}

export async function financialReversalAvailability(record, session = null) {
  const { action, blocked } = await reversalContext(record, session);
  return { action: action ?? null, blocked: blocked ?? null };
}

export async function releaseReservedExtraHoursSeats(schedule, removedCourses, session) {
  const released = new Set();
  for (const slot of schedule.assignedSlots) {
    if (!removedCourses.has(referenceId(slot.course)) || !slot.capacityReserved) continue;
    const key = `${slot.courseOffering}:${slot.slotId}`;
    if (released.has(key)) continue;
    released.add(key);
    const changed = await CourseOffering.updateOne({
      _id: slot.courseOffering, term: schedule.term, course: slot.course,
      slots: { $elemMatch: { _id: slot.slotId, assignedStudentCount: { $gt: 0 } } },
    }, { $inc: { 'slots.$.assignedStudentCount': -1, 'slots.$.remainingCapacity': 1, __v: 1 } }, { session });
    if (changed.modifiedCount !== 1) throw new ApiError(409, 'An assigned seat could not be released. No reversal was applied.');
  }
}

async function revokeScheduleAdditions(request, schedule, student, term, session) {
  if (!request.isHoursActivated) return;
  const remaining = await ExtraHoursRequest.find({
    _id: { $ne: request._id }, student: request.student, term: request.term, coordinatorDecision: 'Approved',
    isHoursActivated: true, settlementStatus: { $in: ['Paid', 'Deferred to Next Installment'] },
  }).session(session).lean();
  const remainingCourses = new Map();
  for (const approval of remaining) {
    for (const course of approval.requestedCourses) {
      const id = referenceId(course.course);
      if (id) remainingCourses.set(id, Math.max(remainingCourses.get(id) || 0, course.creditHours || 0));
    }
  }
  const requestCourses = new Set(request.requestedCourses.map(course => referenceId(course.course)).filter(Boolean));
  const removedCourses = new Set();
  schedule.selectedCourses = schedule.selectedCourses.filter(row => {
    const id = referenceId(row.course);
    const owner = referenceId(row.extraHoursRequest);
    // Older settlements did not record ownership; leave independent mandatory or project courses intact.
    const belongsToRequest = owner ? owner === referenceId(request) : requestCourses.has(id) && !row.isMandatory;
    if (!belongsToRequest || remainingCourses.has(id) || row.isBachelorProject) return true;
    removedCourses.add(id);
    return false;
  });
  await releaseReservedExtraHoursSeats(schedule, removedCourses, session);
  schedule.assignedSlots = schedule.assignedSlots.filter(slot => !removedCourses.has(referenceId(slot.course)));
  const base = schedule.scheduleType === 'Standard' ? 0 : creditAllowance(student);
  const covered = Math.min(Math.max(0, 34 - base),
    remaining.reduce((sum, item) => sum + item.totalRequestedHours, 0),
    [...remainingCourses.values()].reduce((sum, hours) => sum + hours, 0));
  const total = roundHours(schedule.selectedCourses.reduce((sum, row) => sum + row.creditHours, 0));
  schedule.totalRegisteredHours = total;
  schedule.allowedCreditHours = base;
  schedule.extraCreditHours = roundHours(Math.max(0, total - base));
  schedule.remainingCreditHours = roundHours(Math.max(0, base + covered - total));
  schedule.status = 'Draft';
  schedule.version += 1;
  await schedule.save({ session });
  // Avoid resetting the workflow for a different term's schedule.
  if (term.isCurrent && schedule.scheduleType === 'Advising') {
    student.creditHourAllowance = base;
    student.workflowStatus = 'Draft';
    student.blockingStep = 'Awaiting Draft Completion';
  }
}

export async function reverseStaffFinancialRecord(actor, id, body, { session: existingSession } = {}) {
  requireActor(actor, staffFinancialRoles);
  validateId(id);
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
  if (!reason || reason.length > 500) throw new ApiError(400, 'Enter a reversal reason of 1 to 500 characters.');
  const execute = async session => {
    const record = await FinancialRecord.findById(id).session(session);
    if (!record) throw new ApiError(404, 'Financial record not found.');
    const { action, request, schedule, term, blocked } = await reversalContext(record, session);
    if (blocked) throw new ApiError(409, blocked);
    const refund = action === 'refund';
    const simulated = action === 'cancel-sandbox';
    const student = await User.findOne({ _id: request.student, role: schedule.scheduleType === 'Standard' ? 'Normal Student' : 'Advising Student' })
      .select('walletBalance creditHourAllowance workflowStatus blockingStep currentSemester gpa academicStanding').session(session);
    if (!student) throw new ApiError(409, 'The student account is unavailable.');

    if (record.recordType === 'Deferred-Payment Confirmation') await cancelDeferredCharge(record, session);
    await revokeScheduleAdditions(request, schedule, student, term, session);
    if (refund) {
      const balance = cents(student.walletBalance);
      const refunded = balance + cents(record.amount);
      if (!Number.isFinite(student.walletBalance) || balance < 0 || !Number.isSafeInteger(refunded)) {
        throw new ApiError(409, 'The student wallet balance is invalid.');
      }
      student.walletBalance = refunded / 100;
    }
    await student.save({ session });
    request.isHoursActivated = false;
    request.settlementStatus = refund ? 'Refunded' : 'Cancelled';
    request.nextInstallmentTerm = null;
    request.nextInstallment = null;
    await request.save({ session });

    const now = new Date(Math.max(Date.now(), Number(record.createdAt) + 1 || 0));
    const history = { reversalReason: reason, reversedBy: actor._id, reversedAt: now };
    record.set({ status: refund ? 'Refunded' : 'Cancelled', ...history });
    await record.save({ session });
    const closedRecords = [record._id];
    if (simulated) {
      // Replays create additional test receipts for the same single activation.
      const otherReceipts = await FinancialRecord.find({ _id: { $ne: record._id },
        student: record.student, request: record.request, recordType: 'Payment Receipt',
        settlementOption: 'Payment Gateway', paymentMethod: simulatedPaymentMethod, status: 'Completed',
      }).select('_id').session(session).lean();
      const otherIds = otherReceipts.map(item => item._id);
      if (otherIds.length) {
        await FinancialRecord.updateMany({ _id: { $in: otherIds } }, { $set: { status: 'Cancelled', ...history } }, { session });
        closedRecords.push(...otherIds);
      }
    }
    const [reversal] = await FinancialRecord.create([{
      student: record.student, request: record.request, amount: record.amount,
      recordType: refund ? 'Refund' : 'Charge Cancellation',
      settlementOption: record.settlementOption, status: record.status,
      transactionReference: record.transactionReference, deferredChargeReference: record.deferredChargeReference,
      linkedInstallmentTerm: record.linkedInstallmentTerm, linkedInstallment: record.linkedInstallment,
      paymentMethod: refund ? 'Student wallet' : simulated ? simulatedPaymentMethod : null,
      confirmationDate: now, createdAt: now, ...history,
    }], { session });
    if (refund) await notifyStudent({ studentId: student._id, event: 'refund', sourceId: reversal._id, session,
      message: `EGP ${record.amount.toFixed(2)} for your cancelled extra-hours request was refunded to your wallet.` });
    else await notifyStudent({ studentId: student._id, event: 'financialReversal', sourceId: reversal._id, session,
      message: simulated ? `Your simulated extra-hours payment was cancelled. No wallet credit was issued. ${reason}`
        : `Your unpaid deferred charge of EGP ${record.amount.toFixed(2)} was cancelled. No wallet credit was issued. ${reason}` });
    await FinancialReversalRequest.updateMany({ financialRecord: { $in: closedRecords }, status: 'Pending' }, { $set: {
      status: 'Approved', responseNote: reason, reviewedBy: actor._id, reviewedAt: now,
    } }, { session });
    return { id: referenceId(record), reversalId: referenceId(reversal), status: record.status };
  };
  return existingSession ? execute(existingSession) : FinancialRecord.db.transaction(execute);
}
