import PaymentAttempt from '../models/PaymentAttempt.js';
import FinancialRecord from '../models/FinancialRecord.js';
import { referenceId as id } from '../utils/advisingRules.js';

// Only call after loading an authorized request. Never return provider secrets
// or raw callback/card data with request history.
export async function extraHoursHistory(request) {
  const scope = { request: request._id, student: id(request.student) };
  const [attempts, records] = await Promise.all([
    PaymentAttempt.find(scope).select('attemptNumber provider status transactionReference failureReason attemptedAt').sort({ attemptedAt: 1, _id: 1 }).lean(),
    FinancialRecord.find(scope).select('recordType status amount settlementOption transactionReference deferredChargeReference confirmationDate createdAt reversedAt reversalReason').sort({ createdAt: 1, _id: 1 }).lean(),
  ]);
  const history = [{ id: 'submitted', type: 'Request created', at: request.createdAt, status: 'Recorded' }];
  if (request.reviewedAt) history.push({ id: 'decision', type: 'Coordinator decision', at: request.reviewedAt,
    status: request.coordinatorDecision, note: request.coordinatorResponseNote, staffName: request.reviewedBy?.fullName || null });
  else if (request.coordinatorResponseNote === 'Withdrawn by requesting Advisor.') history.push({ id: 'withdrawn', type: 'Advisor withdrawal', at: request.updatedAt, status: 'Cancelled' });
  for (const attempt of attempts) history.push({ id: `attempt:${attempt._id}`, type: `Payment attempt ${attempt.attemptNumber}`,
    at: attempt.attemptedAt, status: attempt.status, provider: attempt.provider, reference: attempt.transactionReference, note: attempt.failureReason });
  for (const record of records) {
    const issuedStatus = record.recordType === 'Payment Receipt' ? 'Completed' : record.recordType === 'Deferred-Payment Confirmation' ? 'Deferred' : record.status;
    history.push({ id: `record:${record._id}`, type: record.recordType, at: record.confirmationDate || record.createdAt,
      status: issuedStatus, amount: record.amount, provider: record.settlementOption,
      note: issuedStatus !== record.status ? `Current record status: ${record.status}` : null,
      reference: record.transactionReference || record.deferredChargeReference });
    if (record.reversedAt && !['Refund', 'Charge Cancellation'].includes(record.recordType)) history.push({
      id: `reversal:${record._id}`, type: 'Charge reversed', at: record.reversedAt, status: record.status, note: record.reversalReason,
    });
  }
  return history.sort((a, b) => new Date(a.at) - new Date(b.at));
}
