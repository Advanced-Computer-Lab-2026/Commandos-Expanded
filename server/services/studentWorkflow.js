import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import SwapRequest from '../models/SwapRequest.js';
import { scheduleDisplayStatus } from '../utils/scheduleWorkflowRules.js';

export const normalStatuses = ['Schedule Assigned', 'Swap Request Open', 'Swap Completed', 'Swap Withdrawn', 'Swap Expired'];
export const advisingStatuses = ['Not Started', 'Draft', 'Ready for Student Review', 'Change Request Pending', 'Pending Approval', 'Awaiting Payment Choice', 'Deferred to Next Installment', 'Ready to Process', 'Processed', 'Reopened'];
export const blockingStatuses = [
  'None',
  'Awaiting Swap Completion',
  'Awaiting Draft Creation',
  'Awaiting Draft Completion',
  'Schedule Validation Issue',
  'Awaiting Student Review',
  'Awaiting Slot-Change Decision',
  'Awaiting Coordinator Approval',
  'Awaiting Payment Choice',
  'Awaiting Payment Completion',
  'Awaiting Schedule Processing',
];
const advisingBlockers = {
  'Not Started': 'Awaiting Draft Creation',
  Draft: 'Awaiting Draft Completion',
  Reopened: 'Awaiting Draft Completion',
  'Ready for Student Review': 'Awaiting Student Review',
  'Change Request Pending': 'Awaiting Slot-Change Decision',
  'Pending Approval': 'Awaiting Coordinator Approval',
  'Awaiting Payment Choice': 'Awaiting Payment Choice',
  'Deferred to Next Installment': 'Awaiting Schedule Processing',
  'Ready to Process': 'Awaiting Schedule Processing',
};
export function workflowFor(student, schedule, swap) {
  const role = student.role || student.studentType;
  let workflowStatus, blockingStep = null, lastUpdate = student.updatedAt;
  if (role === 'Normal Student') {
    const swapStatuses = { Open: 'Swap Request Open', Completed: 'Swap Completed', Withdrawn: 'Swap Withdrawn', Expired: 'Swap Expired' };
    workflowStatus = !schedule ? null : swapStatuses[swap?.status] || (schedule.scheduleType === 'Standard' || schedule.status === 'Processed' ? 'Schedule Assigned' : normalStatuses.includes(student.workflowStatus) ? student.workflowStatus : null);
    lastUpdate = swap?.updatedAt || swap?.createdAt || schedule?.updatedAt || schedule?.createdAt || lastUpdate;
    blockingStep = !schedule ? 'Awaiting Schedule Processing' : workflowStatus === 'Swap Request Open' ? 'Awaiting Swap Completion' : null;
  } else {
    const stored = student.workflowStatus;
    const scheduled = scheduleDisplayStatus(schedule);
    workflowStatus = schedule?.scheduleType === 'Advising' ? scheduled : advisingStatuses.includes(stored) ? stored : scheduled || 'Not Started';
    lastUpdate = schedule?.updatedAt || schedule?.createdAt || lastUpdate;
    if (!advisingStatuses.includes(workflowStatus)) workflowStatus = 'Not Started';
    blockingStep = advisingBlockers[workflowStatus] || null;
    if (workflowStatus !== 'Processed' && schedule?.validationIssues?.length) {
      blockingStep = 'Schedule Validation Issue';
    } else if (workflowStatus === 'Awaiting Payment Choice' && student.blockingStep === 'Awaiting Payment Completion') {
      blockingStep = 'Awaiting Payment Completion';
    }
  }
  return { ...student, workflowStatus, blockingStep, lastUpdate };
}
export async function withStudentWorkflows(students) {
  if (!students.length) return [];
  const term = await AcademicTerm.findOne({ isCurrent: true }).select('_id').lean();
  const ids = students.map(s => s._id || s.id);
  const [schedules, swaps] = term ? await Promise.all([
    Schedule.find({ student: { $in: ids }, term: term._id }).sort({ updatedAt: -1 }).lean(),
    SwapRequest.find({ $or: [{ requesterStudent: { $in: ids } }, { responderStudent: { $in: ids } }], term: term._id }).sort({ updatedAt: -1, createdAt: -1 }).lean(),
  ]) : [[], []];
  return students.map(s => workflowFor(s, schedules.find(r => String(r.student) === String(s._id || s.id)), swaps.find(r => [r.requesterStudent, r.responderStudent].some(id => String(id) === String(s._id || s.id)))));
}
