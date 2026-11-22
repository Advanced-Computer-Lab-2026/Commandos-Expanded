import AcademicTerm from '../models/AcademicTerm.js';
import { deriveWorkflow } from '../utils/studentWorkflowRules.js';
import { loadWorkflowRecords, effectiveSwap } from './studentWorkflowRecords.js';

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
// Retain the directory API's null representation for no status/no blocker.
// Workflow decisions are shared by student-facing and staff-facing records.
export function workflowFor(student, schedule, swap, requests = []) {
  const workflow = deriveWorkflow({ ...student, role: student.role || student.studentType }, schedule, requests, swap);
  const lastUpdate = [student.updatedAt, schedule?.updatedAt, schedule?.createdAt,
    swap?.updatedAt, swap?.createdAt, ...requests.map(request => request.updatedAt || request.createdAt)]
    .filter(Boolean).sort((a, b) => new Date(b) - new Date(a))[0];
  return { ...student, workflowStatus: workflow.status === 'Not Assigned' ? null : workflow.status,
    blockingStep: workflow.blockingStep === 'None' ? null : workflow.blockingStep, lastUpdate };
}
export async function withStudentWorkflows(students) {
  if (!students.length) return [];
  const term = await AcademicTerm.findOne({ isCurrent: true }).select('_id normalStudentSwapDeadline').lean();
  const { schedules, swaps, requests } = await loadWorkflowRecords(students.map(s => s._id || s.id), term);
  return students.map(student => {
    const studentId = String(student._id || student.id);
    const schedule = schedules.find(row => String(row.student) === studentId);
    const swap = swaps.find(row => [row.requesterStudent, row.responderStudent].some(value => String(value) === studentId));
    return workflowFor(student, schedule, effectiveSwap(swap, term), requests.filter(row => String(row.student) === studentId));
  });
}
