import mongoose from 'mongoose';
import User from '../models/User.js';
import Course from '../models/Course.js';
import ActivityLog from '../models/ActivityLog.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import SwapRequest from '../models/SwapRequest.js';
import { ApiError } from '../utils/ApiError.js';
import { pagination, searchText, enumeration } from '../utils/adminValidation.js';
import { academicResults, completedResults, mandatoryCourseState } from '../utils/academicRecords.js';

const STUDENT_ROLES = ['Normal Student', 'Advising Student'];

// Workflow status is derived from the records that represent completed actions.
// User.workflowStatus remains a fallback for workflows that do not yet have a
// dedicated persisted record (for example, later advising approval steps).
export async function currentWorkflow(student, currentTermId) {
  const [schedule, swap] = await Promise.all([
    currentTermId ? Schedule.findOne({ student: student._id, term: currentTermId }).select('scheduleType status updatedAt createdAt').lean() : null,
    student.role === 'Normal Student'
      ? SwapRequest.findOne({ $or: [{ requesterStudent: student._id }, { responderStudent: student._id }] })
        .sort({ updatedAt: -1, createdAt: -1 }).select('status updatedAt createdAt').lean()
      : null,
  ]);

  if (student.role === 'Advising Student' && schedule?.scheduleType === 'Advising') {
    const blockingStep = schedule.status === 'Ready for Student Review'
      ? 'Student review'
      : schedule.status === 'Processed' ? 'None' : 'Schedule draft';
    return { status: schedule.status, blockingStep, lastUpdate: schedule.updatedAt || schedule.createdAt };
  }
  if (student.role === 'Normal Student') {
    if (swap?.status === 'Open') return { status: 'Swap Request Open', blockingStep: 'Swap completion', lastUpdate: swap.updatedAt || swap.createdAt };
    if (swap?.status === 'Completed') return { status: 'Swap Completed', blockingStep: 'None', lastUpdate: swap.updatedAt || swap.createdAt };
    if (schedule?.scheduleType === 'Standard') return { status: 'Schedule Assigned', blockingStep: 'None', lastUpdate: schedule.updatedAt || schedule.createdAt };
  }
  return { status: student.workflowStatus || 'Not Started', blockingStep: student.blockingStep || 'None', lastUpdate: student.updatedAt };
}

export async function listStudents(query) {
  const {page,limit} = pagination(query);
  const filter = {role:{$in:STUDENT_ROLES}};
  if(query.studentType)filter.role=enumeration(query.studentType,STUDENT_ROLES,'studentType');
// 1. Precise Search (Your Feature: Req 51)
    if (query.search) {
      const text = searchText(query.search);
      if (!query.searchBy) filter.$or = ['fullName', 'email', 'studentId'].map(field => ({ [field]: { $regex: text, $options: 'i' } }));
      else {
      const searchField = query.searchBy === 'email' ? 'email' : query.searchBy === 'studentId' ? 'studentId' : 'fullName';
      filter[searchField] = { $regex: text, $options: 'i' };
      }
    }

    // 2. Advisor Filter (from main)
    if (query.advisor) {
      if (query.advisor === 'unassigned') filter.assignedAdvisor = null;
      else if (mongoose.isValidObjectId(query.advisor)) filter.assignedAdvisor = new mongoose.Types.ObjectId(query.advisor);
      else throw new ApiError(400, 'Invalid advisor.');
    }

    // 3. Major Filter (Merge: Support 'unset' and specific majors)
    if (query.major) {
      if (query.major === 'unset') {
        filter.$and = [...(filter.$and || []), { $or: [{ major: null }, { major: { $exists: false } }] }];
      } else {
        filter.major = enumeration(query.major, ['CS', 'DMET'], 'major');
      }
    }

    // 4. Semester Filter (from main)                                                                                                                                      
    if (query.semester) {
      if (query.semester === 'unset') {
        filter.$and = [...(filter.$and || []), { $or: [{ currentSemester: null }, { currentSemester: { $exists: false } }] }];
      } else {
        const semester = Number(query.semester);
        if (!Number.isInteger(semester) || semester < 1 || semester > 10) throw new ApiError(400, 'Invalid semester.');
        filter.currentSemester = semester;
      }
    }

    // 5. Academic Standing (Merge)
    if (query.standing || query.academicStanding) {
      const standingValue = query.standing || query.academicStanding;
      filter.academicStanding = enumeration(standingValue, ['Good Academic Standing', 'Probation'], 'standing');
    }

    // 6. Account Status (from main)
    if (query.accountStatus) {
      filter.isActive = enumeration(query.accountStatus, ['Active', 'Inactive'], 'accountStatus') === 'Active';
    }

    // 7. Workflow Status (Merge: Support a wider range of statuses)
    const statusValue = query.status || query.workflowStatus;
    if (statusValue) {
      enumeration(statusValue, [
        'Schedule Assigned', 'Not Started', 'Swap Request Open', 'Swap Completed', 'Swap Withdrawn', 'Swap Expired',
        'Draft', 'Ready for Student Review', 'Change Request Pending', 'Pending Approval', 'Awaiting Payment Choice',
        'Deferred to Next Installment', 'Ready to Process', 'Processed', 'Reopened',
      ], 'workflow status');
    }

    // Blocking steps are derived with workflow status below.
    // 9. Advising Reason (Your Feature: Req 52)
    if (query.advisingReason && query.advisingReason !== 'All Reasons') {
      filter.advisingReasons = query.advisingReason;
    }


  const computedFilter = Boolean(statusValue || query.blockingStep);
  const [items,total,currentTerm] = await Promise.all([
    User.find(filter).select('_id fullName email studentId role major currentSemester academicStanding isActive workflowStatus blockingStep assignedAdvisor updatedAt').populate('assignedAdvisor','fullName email').sort({fullName:1,_id:1})
      .skip(computedFilter ? 0 : (page-1)*limit).limit(computedFilter ? 0 : limit).lean(),
    User.countDocuments(filter),
    AcademicTerm.findOne({ isCurrent: true }).select('_id').lean(),
  ]);
  let enriched = await Promise.all(items.map(async student => {
    const workflow = await currentWorkflow(student, currentTerm?._id);
    return { ...student, studentType: student.role, workflowStatus: workflow.status,
      blockingStep: workflow.blockingStep, lastUpdate: workflow.lastUpdate };
  }));
  if (statusValue) enriched = enriched.filter(student => student.workflowStatus === statusValue);
  if (query.blockingStep) enriched = enriched.filter(student => student.blockingStep === query.blockingStep);
  if (computedFilter) {
    const matchedTotal = enriched.length;
    enriched = enriched.slice((page - 1) * limit, page * limit);
    return { items: enriched, total: matchedTotal, page, limit };
  }
  return {items: enriched,total,page,limit};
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
  const currentTerm = await AcademicTerm.findOne({ isCurrent: true }).select('_id').lean();
  const workflow = await currentWorkflow(student, currentTerm?._id);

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
    academicStanding: student.academicStanding,
    accountStatus: student.isActive ? 'Active' : 'Inactive',
    assignedAdvisor: student.assignedAdvisor
      ? { id: student.assignedAdvisor._id, fullName: student.assignedAdvisor.fullName, email: student.assignedAdvisor.email }
      : null,
    workflowStatus: workflow.status,
    blockingStep: workflow.blockingStep,
    advisingReasons: student.advisingReasons,
    creditHourAllowance: student.creditHourAllowance,
    bachelorProjectEligibility: student.bachelorProjectEligibility,
    completedCoursesCount: completedResults(academicResults(student, academicCourses)).length,
    failedCoursesCount: mandatoryCourseState(student, academicCourses).failedCourses.length,
    lastUpdate: workflow.lastUpdate,
    recentActivity,
  };
}
