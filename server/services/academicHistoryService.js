import mongoose from 'mongoose';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import Course from '../models/Course.js';
import Schedule from '../models/Schedule.js';
import AcademicTerm from '../models/AcademicTerm.js';

export async function getAcademicHistory(studentId, actor) {
  if (!mongoose.isValidObjectId(studentId)) throw new ApiError(400, 'Invalid student ID');
  if (!actor || !['Advising Student', 'Advisor', 'Coordinator'].includes(actor.role)) throw new ApiError(403, 'Academic history access is not permitted');
  if (actor.role === 'Advising Student' && String(actor._id) !== String(studentId)) throw new ApiError(403, 'You may view only your own academic history');

  const student = await User.findOne({ _id: studentId, role: 'Advising Student' }).select('fullName studentId assignedAdvisor major faculty gpa currentSemester completedCourses academicResults failedCourses unattendedCourses').populate('assignedAdvisor', 'fullName email').populate('failedCourses unattendedCourses', 'code name creditHours').lean();
  if (!student) throw new ApiError(404, 'Student not found');

  const [catalogue, term] = await Promise.all([
    Course.find({ faculty: student.faculty, major: { $in: student.major ? [student.major, 'Both', 'None'] : ['Both', 'None'] } }).populate('prerequisites', 'code name').sort('recommendedSemester code').lean(),
    AcademicTerm.findOne({ isCurrent: true }).sort({ termStartDate: -1 }).lean(),
  ]);
  const schedule = term ? await Schedule.findOne({ student: student._id, term: term._id }).populate('selectedCourses.course', 'code name creditHours').lean() : null;
  const normalizeSeason = value => {
    const key = String(value || '').toLowerCase().replace(/[^a-z]/g, '');
    return ({ winter: 'Winter', spring: 'Spring', firstmakeup: 'First Makeup', secondmakeup: 'Second Makeup', summer: 'Summer' })[key] || value;
  };
  const records = [...(student.academicResults || []), ...student.completedCourses];
  const transcript = [];
  const seen = new Set();
  for (const record of records) {
    const course = catalogue.find(course => String(course._id) === String(record.course) || course.code === record.courseCode);
    const outcome = record.outcome || ({ F: 'Failed', U: 'Unattended', I: 'Incomplete', W: 'Withdrawn' })[String(record.grade).toUpperCase()] || 'Passed';
    const result = { ...record, outcome, season: normalizeSeason(record.season), courseCode: record.courseCode || course?.code, courseName: record.courseName || course?.name || record.courseCode, creditHours: record.creditHours ?? course?.creditHours ?? 0 };
    const key = JSON.stringify([result.courseCode, result.academicYear, result.season, result.grade]);
    if (!seen.has(key)) { transcript.push(result); seen.add(key); }
  }
  const completed = [...new Map(transcript.filter(record => record.outcome === 'Passed').map(record => [record.courseCode, record])).values()];
  const undatedResults = [];
  for (const [courses, outcome] of [[student.failedCourses, 'Failed'], [student.unattendedCourses, 'Unattended']]) {
    for (const course of courses) {
      if (!transcript.some(record => record.courseCode === course.code && record.outcome === outcome)) undatedResults.push({ courseCode: course.code || String(course._id), courseName: course.name || 'Unknown course', creditHours: course.creditHours ?? null, outcome, grade: outcome === 'Failed' ? 'F' : 'U' });
    }
  }
  const current = (schedule?.selectedCourses || []).map(record => ({ courseCode: record.courseCode || record.course?.code, courseName: record.courseName || record.course?.name, creditHours: record.creditHours ?? record.course?.creditHours ?? 0 }));
  const done = new Set(completed.map(course => course.courseCode));
  const enrolled = new Set(current.map(course => course.courseCode));
  const remaining = catalogue.filter(course => !done.has(course.code) && !enrolled.has(course.code)).map(course => ({
    courseCode: course.code, courseName: course.name, creditHours: course.creditHours, offeringSeason: course.offeringSeason,
    prerequisites: [...new Set([...(course.prerequisiteCodes || []), ...course.prerequisites.map(prerequisite => prerequisite.code)])],
  }));

  return {
    student: { id: student._id, fullName: student.fullName, studentId: student.studentId, advisor: student.assignedAdvisor, major: student.major, gpa: student.gpa, currentSemester: student.currentSemester, completedHours: completed.reduce((sum, course) => sum + course.creditHours, 0) },
    completed,
    transcript,
    undatedResults,
    current,
    remaining,
    currentTerm: term?.name || null,
    failed: student.failedCourses,
    unattended: student.unattendedCourses,
  };
}

export async function getAnnualTranscript(studentId, year, actor) {
  if (!mongoose.isValidObjectId(studentId)) throw new ApiError(400, 'Invalid student ID');

  const history = await getAcademicHistory(studentId, actor);
  return history.transcript.filter(c => c.academicYear === year);
}
