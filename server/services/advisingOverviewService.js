import User from '../models/User.js';
import ActivityLog from '../models/ActivityLog.js';
import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import { ApiError } from '../utils/ApiError.js';
import { validateId } from '../utils/advisingRules.js';
import { academicResults, mandatoryCourseState } from '../utils/academicRecords.js';
import { bachelorEligibility, creditAllowance, isProbation } from './bachelorProjectService.js';
import { withStudentWorkflows } from './studentWorkflow.js';
import { summarizeHourPlan } from './studentHourPlanService.js';

export async function getAdvisorOverview(advisorId) {
  const [students, term, recentActions] = await Promise.all([
    User.find({ role: 'Advising Student', assignedAdvisor: advisorId }).select('_id fullName studentId role updatedAt').lean(),
    AcademicTerm.findOne({ isCurrent: true }).select('name academicYear season advisingDeadline').lean(),
    ActivityLog.find({ staffMember: advisorId }).sort({ actionDate: -1, _id: -1 }).limit(5)
      .select('student studentId action actionDate').populate('student', 'fullName').lean(),
  ]);
  const roster = await withStudentWorkflows(students);
  const planning = ['Not Started', 'Draft', 'Reopened'];
  const priority = ['Change Request Pending', ...planning, 'Ready to Process'];
  return {
    term,
    counts: {
      assigned: roster.length,
      needsPlanning: roster.filter(student => planning.includes(student.workflowStatus)).length,
      changeRequests: roster.filter(student => student.workflowStatus === 'Change Request Pending').length,
      readyToProcess: roster.filter(student => student.workflowStatus === 'Ready to Process').length,
    },
    attention: roster.filter(student => priority.includes(student.workflowStatus))
      .sort((a, b) => priority.indexOf(a.workflowStatus) - priority.indexOf(b.workflowStatus) || a.fullName.localeCompare(b.fullName)).slice(0, 5),
    recentActions,
  };
}

export async function getStudentOverview(studentId) {
  validateId(studentId);
  const student = await User.findOne({ _id: studentId, role: 'Advising Student' }).lean();
  if (!student) throw new ApiError(404, 'Advising student not found.');
  const [courses, term] = await Promise.all([
    Course.find({ isDeleted: { $ne: true } }).lean(), AcademicTerm.findOne({ isCurrent: true }).select('_id').lean(),
  ]);
  const eligibility = bachelorEligibility(student, courses);
  const reasons = new Set((student.advisingReasons || []).filter(reason => reason !== 'Probation'));
  if (isProbation(student)) reasons.add('Probation');
  if (!['CS', 'DMET'].includes(student.major)) reasons.add('Undeclared CS or DMET major');
  const state = mandatoryCourseState(student, courses);
  if (state.unattendedCourses.length) reasons.add('Unattended courses');
  const failures = new Map();
  for (const result of academicResults(student, courses).filter(row => row.outcome === 'Failed')) {
    const key = `${result.academicYear}:${result.season}`;
    if (!failures.has(key)) failures.set(key, new Set());
    failures.get(key).add(result.courseId || result.courseCode);
  }
  if ([...failures.values()].some(values => values.size > 2)) reasons.add('More than two failed courses in a season');
  const scope = { student: studentId, term: term?._id };
  const [schedule, extras] = term ? await Promise.all([
    Schedule.findOne(scope).lean(), ExtraHoursRequest.find(scope).lean(),
  ]) : [null, []];
  const [workflow] = await withStudentWorkflows([student]);

  return {
    studentId: student._id,
    fullName: student.fullName,
    currentSemester: student.currentSemester,
    academicStanding: isProbation(student) ? 'Probation' : 'Good Academic Standing',
    advisingReasons: [...reasons],
    calculatedAllowance: creditAllowance(student),
    ...summarizeHourPlan(student, extras),
    bachelorProjectEligible: eligibility.eligible,
    bachelorProjectAssessment: eligibility,
    scheduleStatus: schedule?.status || 'Not Started',
    workflowStatus: workflow.workflowStatus, blockingStep: workflow.blockingStep,
  };
}
