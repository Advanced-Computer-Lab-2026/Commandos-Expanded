import mongoose from 'mongoose';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';

export async function getAcademicHistory(studentId) {
  if (!mongoose.isValidObjectId(studentId)) throw new ApiError(400, 'Invalid student ID');

  const student = await User.findById(studentId).select('completedCourses failedCourses unattendedCourses').lean();
  if (!student) throw new ApiError(404, 'Student not found');

  return {
    completed: student.completedCourses,
    failed: student.failedCourses,
    unattended: student.unattendedCourses,
  };
}

export async function getAnnualTranscript(studentId, year) {
  if (!mongoose.isValidObjectId(studentId)) throw new ApiError(400, 'Invalid student ID');

  const student = await User.findById(studentId).select('completedCourses').lean();
  if (!student) throw new ApiError(404, 'Student not found');

  return student.completedCourses.filter(c => c.academicYear === year);
}
