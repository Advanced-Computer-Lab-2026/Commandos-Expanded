// Shared by the processing transition and the read-only workflow projections.
export function extraHoursBlocker(request) {
  const decision = request.coordinatorDecision ?? request.status;
  if (decision === 'Pending') return 'approval';
  if (decision !== 'Approved') return null;
  const state = request.settlementStatus;
  if (['Cancelled', 'Refunded'].includes(state)) return request.isHoursActivated ? 'inconsistent' : null;
  if (['Paid', 'Deferred to Next Installment'].includes(state)) return request.isHoursActivated ? null : 'inconsistent';
  return state === 'Awaiting Payment Choice' && request.paymentChoice !== 'Pay Now' ? 'choice' : 'payment';
}

export function scheduleDisplayStatus(schedule) {
  if (schedule?.status === 'Draft' && schedule.reopeningReason?.trim()) return 'Reopened';
  return schedule?.status;
}
