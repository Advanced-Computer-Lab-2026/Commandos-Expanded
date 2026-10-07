import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import SwapRequest from '../models/SwapRequest.js';

export const normalStatuses = ['Schedule Assigned', 'Swap Request Open', 'Swap Completed', 'Swap Withdrawn', 'Swap Expired'];
export const advisingStatuses = ['Not Started', 'Draft', 'Ready for Student Review', 'Change Request Pending', 'Pending Approval', 'Awaiting Payment Choice', 'Deferred to Next Installment', 'Ready to Process', 'Processed and Reopened'];
export const blockingStatuses = ['Pending student review', 'Schedule incomplete', 'Pending swap request', 'Schedule not assigned'];
export function workflowFor(student, schedule, swap) {
  const role = student.role || student.studentType;
  let workflowStatus, blockingStep = null, lastUpdate = student.updatedAt;
  if (role === 'Normal Student') {
    const swapStatuses = { Open: 'Swap Request Open', Completed: 'Swap Completed', Withdrawn: 'Swap Withdrawn', Expired: 'Swap Expired' };
    workflowStatus = swapStatuses[swap?.status] || (schedule?.scheduleType === 'Standard' || schedule?.status === 'Processed' ? 'Schedule Assigned' : normalStatuses.includes(student.workflowStatus) ? student.workflowStatus : null);
    lastUpdate = swap?.updatedAt || swap?.createdAt || schedule?.updatedAt || schedule?.createdAt || lastUpdate;
    blockingStep = workflowStatus === 'Swap Request Open' ? 'Pending swap request' : !schedule && workflowStatus !== 'Schedule Assigned' ? 'Schedule not assigned' : null;
  } else {
    const stored = ['Processed', 'Reopened'].includes(student.workflowStatus) ? 'Processed and Reopened' : student.workflowStatus;
    const scheduled = ['Processed', 'Reopened'].includes(schedule?.status) ? 'Processed and Reopened' : schedule?.status;
    workflowStatus = schedule?.scheduleType === 'Advising' ? scheduled : advisingStatuses.includes(stored) ? stored : scheduled || 'Not Started';
    lastUpdate = schedule?.updatedAt || schedule?.createdAt || lastUpdate;
    if (!advisingStatuses.includes(workflowStatus)) workflowStatus = 'Not Started';
    blockingStep = workflowStatus === 'Ready for Student Review' ? 'Pending student review' : workflowStatus !== 'Processed and Reopened' ? 'Schedule incomplete' : null;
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
