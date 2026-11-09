import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import SwapRequest from '../models/SwapRequest.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import MandatoryRemovalRequest from '../models/MandatoryRemovalRequest.js';
import GraduationPlan from '../models/GraduationPlan.js';
import ExitExamRequest from '../models/ExitExamRequest.js';
import FinancialReversalRequest from '../models/FinancialReversalRequest.js';
import { pagination, enumeration, searchText, objectId } from '../utils/adminValidation.js';
import { extraHoursBlocker, scheduleDisplayStatus } from '../utils/scheduleWorkflowRules.js';

const id = value => String(value?._id ?? value ?? '');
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

export async function listWorkflowDashboard(query = {}) {
  const { page, limit } = pagination(query);
  const groupBy = enumeration(query.groupBy || 'studentType', ['studentType', 'requestType', 'advisor'], 'grouping');
  const filter = { role: { $in: ['Normal Student', 'Advising Student'] } };
  if (query.studentType) filter.role = enumeration(query.studentType, ['Normal Student', 'Advising Student'], 'student type');
  if (query.advisorId) filter.assignedAdvisor = query.advisorId === 'unassigned' ? null : objectId(query.advisorId);
  const search = searchText(query.search);
  if (search) filter.$or = ['fullName', 'studentId', 'email'].map(field => ({ [field]: { $regex: search, $options: 'i' } }));
  const [students, term, advisors] = await Promise.all([
    User.find(filter).select('fullName email studentId role assignedAdvisor updatedAt').populate('assignedAdvisor', 'fullName').sort({ fullName: 1, _id: 1 }).lean(),
    AcademicTerm.findOne({ isCurrent: true }).select('name advisingDeadline normalStudentSwapDeadline').lean(),
    User.find({ role: 'Advisor' }).select('fullName').sort('fullName').lean(),
  ]);
  const ids = students.map(s => s._id), scope = { student: { $in: ids }, ...(term ? { term: term._id } : {}) };
  const [schedules, swaps, slots, extras, removals, plans, exams, reversals] = await Promise.all([
    term ? Schedule.find({ ...scope }).lean() : [],
    term ? SwapRequest.find({ term: term._id, $or: [{ requesterStudent: { $in: ids } }, { responderStudent: { $in: ids } }] }).sort({ updatedAt: -1, _id: -1 }).lean() : [],
    term ? SlotChangeRequest.find(scope).lean() : [], term ? ExtraHoursRequest.find(scope).lean() : [],
    term ? MandatoryRemovalRequest.find(scope).lean() : [], GraduationPlan.find({ student: { $in: ids }, status: { $ne: 'Private Draft' } }).lean(),
    ExitExamRequest.find({ student: { $in: ids } }).lean(),
    term ? FinancialReversalRequest.find(scope).lean() : [],
  ]);
  const requestRows = [
    ...reversals.map(r => ({ ...r, type: 'Financial Reversal', link: '/coordinator/extra-hours-requests/financial-records' })),
    ...slots.map(r => ({ ...r, type: 'Slot Change', link: '/coordinator/slot-changes' })),
    ...extras.map(r => ({ ...r, type: 'Extra Hours', status: r.coordinatorDecision, link: '/coordinator/extra-hours-requests' })),
    ...removals.map(r => ({ ...r, type: 'Mandatory Removal', link: '/coordinator/mandatory-removal-requests' })),
    ...plans.map(r => ({ ...r, type: 'Graduation Plan', link: '/coordinator/graduation-plans' })),
    ...exams.map(r => ({ ...r, type: 'Exit Exam', link: '/coordinator/exit-exams' })),
  ];
  const requestTypes = ['Group Swap', 'Slot Change', 'Extra Hours', 'Mandatory Removal', 'Graduation Plan', 'Exit Exam', 'Financial Reversal'];
  if (query.requestType) enumeration(query.requestType, ['None', ...requestTypes], 'request type');
  let items = students.map(student => {
    const schedule = schedules.find(s => id(s.student) === id(student));
    const requests = requestRows.filter(r => id(r.student) === id(student));
    const swap = swaps.find(r => [id(r.requesterStudent), id(r.responderStudent)].includes(id(student)));
    // Expiration is derived even if nobody has opened the swap listing to persist it yet.
    const effectiveSwap = swap?.status === 'Open' && term && new Date(term.normalStudentSwapDeadline) < new Date() ? { ...swap, status: 'Expired' } : swap;
    const workflow = deriveWorkflow(student, schedule, requests, effectiveSwap);
    const allRequests = [...requests, ...(effectiveSwap ? [{ ...effectiveSwap, type: 'Group Swap', link: null }] : [])];
    const awaitingAction = allRequests.filter(r => ['Pending', 'Submitted', 'Open'].includes(r.status));
    return { id: id(student), fullName: student.fullName, email: student.email, studentId: student.studentId,
      studentType: student.role, advisor: student.assignedAdvisor ? { id: id(student.assignedAdvisor), fullName: student.assignedAdvisor.fullName } : null,
      workflowStatus: workflow.status, blockingStep: workflow.blockingStep,
      lastUpdate: [student.updatedAt, schedule?.updatedAt, ...allRequests.map(r => r.updatedAt)].filter(Boolean).sort((a,b) => new Date(b)-new Date(a))[0],
      requests: allRequests.map(r => ({ id: id(r), type: r.type, status: r.status, link: r.link, awaitingAction: awaitingAction.includes(r) })),
      pendingRequestTypes: [...new Set(awaitingAction.map(r => r.type))],
    };
  });
  if (query.requestType) items = items.filter(s => query.requestType === 'None' ? !s.pendingRequestTypes.length : s.requests.some(r => r.type === query.requestType));
  if (query.status) items = items.filter(s => s.workflowStatus === query.status);
  const groups = new Map();
  for (const s of items) {
    s.groupKeys = groupBy === 'studentType' ? [s.studentType] : groupBy === 'advisor' ? [s.advisor?.id || 'unassigned'] : s.requests.length ? [...new Set(s.requests.map(r => r.type))] : ['None'];
    for (const key of s.groupKeys) { const previous = groups.get(key); groups.set(key, { key, label: groupBy === 'advisor' ? s.advisor?.fullName || 'Unassigned' : key, count: (previous?.count || 0)+1 }); }
  }
  return { items: items.slice((page-1)*limit, page*limit), total: items.length, page, limit,
    groupBy, groups: [...groups.values()], advisors: advisors.map(a => ({ id: id(a), fullName: a.fullName })), requestTypes,
    term: term ? { id: id(term), name: term.name } : null };
}
