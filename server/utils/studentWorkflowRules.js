import { extraHoursBlocker, scheduleDisplayStatus } from './scheduleWorkflowRules.js';

export function deriveWorkflow(student, schedule, requests = [], swap = null) {
  // Stored User workflowStatus/blockingStep are intentionally never consulted.
  if (student.role === 'Normal Student') {
    if (!schedule || schedule.status !== 'Processed') return { status: 'Not Assigned', blockingStep: 'Awaiting Schedule Processing' };
    const states = { Open: 'Swap Request Open', Completed: 'Swap Completed', Withdrawn: 'Swap Withdrawn', Expired: 'Swap Expired' };
    return { status: states[swap?.status] || 'Schedule Assigned', blockingStep: swap?.status === 'Open' ? 'Awaiting Swap Completion' : 'None' };
  }
  if (!schedule) return { status: 'Not Started', blockingStep: 'Awaiting Draft Creation' };
  if (schedule.status === 'Processed') return { status: 'Processed', blockingStep: 'None' };
  const draftStatus = scheduleDisplayStatus(schedule);
  if (schedule.validationIssues?.length) return { status: draftStatus, blockingStep: 'Schedule Validation Issue' };
  if (requests.some(r => r.type === 'Slot Change' && r.status === 'Pending')) return { status: 'Change Request Pending', blockingStep: 'Awaiting Slot-Change Decision' };
  if (requests.some(r => ['Extra Hours', 'Mandatory Removal', 'Financial Reversal'].includes(r.type) && r.status === 'Pending')) return { status: 'Pending Approval', blockingStep: 'Awaiting Coordinator Approval' };
  const extra = requests.filter(r => r.type === 'Extra Hours' && r.status === 'Approved');
  if (extra.some(r => extraHoursBlocker(r) === 'inconsistent')) return { status: 'Pending Approval', blockingStep: 'Schedule Validation Issue' };
  if (extra.some(r => ['choice', 'payment'].includes(extraHoursBlocker(r)))) return { status: 'Awaiting Payment Choice', blockingStep: extra.some(r => extraHoursBlocker(r) === 'payment') ? 'Awaiting Payment Completion' : 'Awaiting Payment Choice' };
  if (extra.some(r => r.settlementStatus === 'Deferred to Next Installment' && r.isHoursActivated)) return { status: 'Deferred to Next Installment', blockingStep: 'Awaiting Schedule Processing' };
  if (schedule.status === 'Ready for Student Review' && extra.length && extra.every(r => !extraHoursBlocker(r))) return { status: 'Ready to Process', blockingStep: 'Awaiting Schedule Processing' };
  return { status: draftStatus, blockingStep: schedule.status === 'Ready for Student Review' ? 'Awaiting Student Review' : 'Awaiting Draft Completion' };
}
