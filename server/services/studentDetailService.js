import mongoose from 'mongoose';
import User from '../models/User.js';
import ActivityLog from '../models/ActivityLog.js';
import { ApiError } from '../utils/ApiError.js';
import { pagination, searchText, enumeration } from '../utils/adminValidation.js';

const STUDENT_ROLES = ['Normal Student', 'Advising Student'];

export async function listStudents(query) {
  const {page,limit} = pagination(query);
  const filter = {role:{$in:STUDENT_ROLES}};
  if(query.studentType)filter.role=enumeration(query.studentType,STUDENT_ROLES,'studentType');
  const search=searchText(query.search);
  if(search)filter.$or=['fullName','email','studentId'].map(field=>({[field]:{$regex:search,$options:'i'}}));
  const [items,total]=await Promise.all([
    User.find(filter).select('_id fullName email studentId role major isActive workflowStatus assignedAdvisor').populate('assignedAdvisor','fullName email').sort({fullName:1,_id:1}).skip((page-1)*limit).limit(limit).lean(),
    User.countDocuments(filter),
  ]);
  return {items,total,page,limit};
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
    workflowStatus: student.workflowStatus,
    blockingStep: student.blockingStep,
    advisingReasons: student.advisingReasons,
    creditHourAllowance: student.creditHourAllowance,
    bachelorProjectEligibility: student.bachelorProjectEligibility,
    completedCoursesCount: student.completedCourses.length,
    failedCoursesCount: student.failedCourses.length,
    lastUpdate: student.updatedAt,
    recentActivity,
  };
}
