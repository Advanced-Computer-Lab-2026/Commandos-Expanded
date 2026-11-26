import mongoose from 'mongoose';
import User from '../models/User.js';
import Course from '../models/Course.js';
import ActivityLog from '../models/ActivityLog.js';
import { withStudentWorkflows, normalStatuses, advisingStatuses, blockingStatuses } from './studentWorkflow.js';
import { ApiError } from '../utils/ApiError.js';
import { pagination, searchText, enumeration } from '../utils/adminValidation.js';
import { academicResults, completedResults, mandatoryCourseState } from '../utils/academicRecords.js';
import { getStudentOverview } from './advisingOverviewService.js';

const STUDENT_ROLES = ['Normal Student', 'Advising Student'];

function filterSelections(value, label) {
  if (value === undefined || value === '') return [];
  const values = Array.isArray(value) ? value : [value];
  if (values.length > 100 || values.some(item => typeof item !== 'string' || !item)) throw new ApiError(400, `Invalid ${label}.`);
  return [...new Set(values)];
}

export async function listStudents(query) {
  const { page, limit } = pagination(query);
  const filter = { role: { $in: STUDENT_ROLES } };
  const apply = (parameter, field, allowed, label = parameter) => {
    const values = filterSelections(parameter, label).map(value => enumeration(value, allowed, label));
    if (values.length) filter[field] = { $in: values };
    return values;
  };
  apply(query.studentType, 'role', STUDENT_ROLES, 'studentType');
  if (query.search) {
    const text = searchText(query.search);
    if (!query.searchBy) filter.$or = ['fullName', 'email', 'studentId'].map(field => ({ [field]: { $regex: text, $options: 'i' } }));
    else {
      const field = query.searchBy === 'email' ? 'email' : query.searchBy === 'studentId' ? 'studentId' : 'fullName';
      filter[field] = { $regex: text, $options: 'i' };
    }
  }
  const advisors = filterSelections(query.advisor, 'advisor').map(value => {
    if (value === 'unassigned') return null;
    if (!mongoose.isValidObjectId(value)) throw new ApiError(400, 'Invalid advisor.');
    return new mongoose.Types.ObjectId(value);
  });
  if (advisors.length) filter.assignedAdvisor = { $in: advisors };
  const majors = filterSelections(query.major, 'major').map(value => enumeration(value, ['CS', 'DMET', 'unset'], 'major'));
  if (majors.length) filter.major = { $in: majors.map(value => value === 'unset' ? null : value) };
  const semesters = filterSelections(query.semester, 'semester').map(value => {
    if (value === 'unset') return null;
    const semester = Number(value);
    if (!Number.isInteger(semester) || semester < 1 || semester > 10) throw new ApiError(400, 'Invalid semester.');
    return semester;
  });
  if (semesters.length) filter.currentSemester = { $in: semesters };
  apply(query.standing || query.academicStanding, 'academicStanding', ['Good Academic Standing', 'Probation'], 'standing');
  const accountStatuses = filterSelections(query.accountStatus, 'accountStatus').map(value => enumeration(value, ['Active', 'Inactive'], 'accountStatus'));
  if (accountStatuses.length) filter.isActive = { $in: accountStatuses.map(value => value === 'Active') };
  const statuses = filterSelections(query.status || query.workflowStatus, 'workflow status').map(value => enumeration(value, [...normalStatuses, ...advisingStatuses], 'workflow status'));
  const blocking = filterSelections(query.blockingStep, 'blocking status').map(value => enumeration(value, blockingStatuses, 'blocking status'));
  const reasons = filterSelections(query.advisingReason, 'advising reason').filter(value => value !== 'All Reasons');
  if (reasons.length) filter.advisingReasons = { $in: reasons };
  const computedFilter = statuses.length > 0 || blocking.length > 0;
  const [items, total] = await Promise.all([
    User.find(filter).select('_id fullName email studentId role major currentSemester academicStanding isActive workflowStatus blockingStep assignedAdvisor updatedAt').populate('assignedAdvisor', 'fullName email').sort({ fullName: 1, _id: 1 })
      .skip(computedFilter ? 0 : (page - 1) * limit).limit(computedFilter ? 0 : limit).lean(),
    User.countDocuments(filter),
  ]);
  let enriched = await withStudentWorkflows(items);
  if (statuses.length) enriched = enriched.filter(student => statuses.includes(student.workflowStatus));
  if (blocking.length) enriched = enriched.filter(student => blocking.some(value => value === 'None' ? !student.blockingStep : student.blockingStep === value));
  enriched = enriched.map(student => ({ ...student, studentType: student.role }));
  if (computedFilter) return { items: enriched.slice((page - 1) * limit, page * limit), total: enriched.length, page, limit };
  return { items: enriched, total, page, limit };
}
/* Req 9 — full detail of one GUC student, opened from the directory search/filter results. */
export async function getStudentDetail(studentId) {
  if (!mongoose.isValidObjectId(studentId)) throw new ApiError(400, 'Invalid student id');

  // The two lookups are independent (the id is already validated), so they run in parallel.
  const [student, recentActivity] = await Promise.all([
    User.findOne({ _id: studentId, role: { $in: STUDENT_ROLES } })
      .select('-password -resetPasswordOTP -resetPasswordExpires -calendarSync')
      .populate('assignedAdvisor', 'fullName email'),
    ActivityLog.find({ student: studentId })
      .sort('-actionDate')
      .limit(10)
      .select('action staffFullName staffEmail staffRole actionDate metadata')
      .lean(),
  ]);
  if (!student) throw new ApiError(404, 'Student not found');
  const codes = [...new Set([...(student.academicResults ?? []), ...(student.completedCourses ?? [])]
    .filter(row => !row.course).map(row => row.courseCode).filter(Boolean))];
  const academicCourses = codes.length ? await Course.find({ code: { $in: codes } }).select('code name creditHours').lean() : [];
  const [studentWithWorkflow] = await withStudentWorkflows([student.toObject()]);
  const overview = student.role === 'Advising Student' ? await getStudentOverview(String(student._id)) : null;

  return {
    id: student._id,
    fullName: student.fullName,
    email: student.email,
    studentId: student.studentId,
    studentType: student.role,
    major: student.major,
    faculty: student.faculty,
    currentSemester: student.currentSemester,
    studyGroup: student.studyGroup,
    gpa: student.gpa,
    academicStanding: overview?.academicStanding ?? student.academicStanding,
    accountStatus: student.isActive ? 'Active' : 'Inactive',
    assignedAdvisor: student.assignedAdvisor
      ? { id: student.assignedAdvisor._id, fullName: student.assignedAdvisor.fullName, email: student.assignedAdvisor.email }
      : null,
    workflowStatus: overview?.workflowStatus ?? studentWithWorkflow.workflowStatus,
    blockingStep: overview?.blockingStep ?? studentWithWorkflow.blockingStep,
    advisingReasons: overview?.advisingReasons ?? student.advisingReasons,
    creditHourAllowance: overview?.calculatedAllowance ?? student.creditHourAllowance,
    standardAllowance: overview?.standardAllowance ?? null,
    plannedOrdinaryHours: overview?.plannedOrdinaryHours ?? null,
    plannedSemesterLoad: overview?.plannedSemesterLoad ?? null,
    bachelorProjectEligibility: overview?.bachelorProjectEligible ?? student.bachelorProjectEligibility,
    bachelorProjectEligibilityReason: overview?.bachelorProjectAssessment?.reason ?? null,
    completedCoursesCount: completedResults(academicResults(student, academicCourses)).length,
    failedCoursesCount: mandatoryCourseState(student, academicCourses).failedCourses.length,
    lastUpdate: studentWithWorkflow.lastUpdate,
    recentActivity,
  };
}
