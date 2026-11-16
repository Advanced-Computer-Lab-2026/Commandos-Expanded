import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import GraduationPlan from '../models/GraduationPlan.js';
import ExitExamRequest from '../models/ExitExamRequest.js';
import { pagination, enumeration, searchText, objectId } from '../utils/adminValidation.js';
import { deriveWorkflow } from '../utils/studentWorkflowRules.js';
import { loadWorkflowRecords, effectiveSwap } from './studentWorkflowRecords.js';
export { deriveWorkflow } from '../utils/studentWorkflowRules.js';

const id = value => String(value?._id ?? value ?? '');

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
  const ids = students.map(s => s._id);
  const [{ schedules, swaps, requests: currentRequests }, plans, exams] = await Promise.all([
    loadWorkflowRecords(ids, term),
    GraduationPlan.find({ student: { $in: ids }, status: { $ne: 'Private Draft' } }).lean(),
    ExitExamRequest.find({ student: { $in: ids } }).lean(),
  ]);
  const requestRows = [
    ...currentRequests,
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
    const currentSwap = effectiveSwap(swap, term);
    const workflow = deriveWorkflow(student, schedule, requests, currentSwap);
    const allRequests = [...requests, ...(currentSwap ? [{ ...currentSwap, type: 'Group Swap', link: null }] : [])];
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
