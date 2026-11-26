import User from '../models/User.js';
import FinancialRecord from '../models/FinancialRecord.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import { requireActor, referenceId, deriveWalletHistory, extraHoursStudentRoles } from '../utils/advisingRules.js';
import { ApiError } from '../utils/ApiError.js';

export async function getMyWallet(actor) {
  requireActor(actor, extraHoursStudentRoles);
  const id = referenceId(actor);
  if (actor.role === 'Normal Student' && !await ExtraHoursRequest.exists({ student: id })) {
    throw new ApiError(403, 'The wallet is available for normal students with an extra-hours request.');
  }
  const target = await User.findOne({ _id: id, role: actor.role }).select('walletBalance').lean();
  if (!target) throw new ApiError(404, 'Student not found.');
  deriveWalletHistory(target.walletBalance, []);
  const records = await FinancialRecord.find({ student: id })
    .select('request amount recordType settlementOption status transactionReference createdAt').lean();
  try {
    return { ...deriveWalletHistory(target.walletBalance, records), historyAvailable: true };
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 409) throw error;
    return { balance: target.walletBalance, transactions: null, historyAvailable: false, historyIssue: error.message };
  }
}

export async function getMyFinancialHistory(actor) {
  requireActor(actor, extraHoursStudentRoles);
  const records = await FinancialRecord.find({ student: referenceId(actor), recordType: { $in: ['Payment Receipt', 'Deferred-Payment Confirmation'] } })
    .populate({ path: 'request', select: 'totalRequestedHours totalCost term', populate: { path: 'term', select: 'name academicYear season' } })
    .select('request amount recordType settlementOption status transactionReference deferredChargeReference linkedInstallmentTerm paymentMethod confirmationDate createdAt')
    .sort({ confirmationDate: -1, createdAt: -1, _id: -1 }).lean();
  return { items: records.map(record => ({
    id: referenceId(record), requestId: referenceId(record.request),
    term: record.request?.term ? { name: record.request.term.name, academicYear: record.request.term.academicYear, season: record.request.term.season } : null,
    requestedHours: record.request?.totalRequestedHours ?? null,
    amount: record.amount,
    recordType: record.recordType,
    settlementOption: record.settlementOption,
    status: record.status,
    paymentMethod: record.recordType === 'Payment Receipt' ? record.paymentMethod || record.settlementOption : null,
    transactionReference: record.recordType === 'Payment Receipt' ? record.transactionReference || null : null,
    deferredChargeReference: record.recordType === 'Deferred-Payment Confirmation' ? record.deferredChargeReference || null : null,
    linkedInstallmentTerm: record.recordType === 'Deferred-Payment Confirmation' ? record.linkedInstallmentTerm || null : null,
    confirmationDate: record.confirmationDate || record.createdAt,
  })) };
}
