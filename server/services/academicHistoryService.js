import { ApiError } from '../utils/ApiError.js';
import Course from '../models/Course.js';
import Schedule from '../models/Schedule.js';
import AcademicTerm from '../models/AcademicTerm.js';
import { getAcademicRecord } from './academicRecordService.js';
import { completedResults, mandatoryCourseState, validAcademicYear } from '../utils/academicRecords.js';

export async function getAcademicHistory(studentId, actor) {
  const { student, results: transcript } = await getAcademicRecord(actor, studentId);

  const [catalogue, term] = await Promise.all([
    Course.find({ faculty: student.faculty, major: { $in: student.major ? [student.major, 'Both', 'None'] : ['Both', 'None'] } }).populate('prerequisites', 'code name').sort('recommendedSemester code').lean(),
    AcademicTerm.findOne({ isCurrent: true }).sort({ termStartDate: -1 }).lean(),
  ]);
  const schedule = term ? await Schedule.findOne({ student: student._id, term: term._id }).populate('selectedCourses.course', 'code name creditHours').lean() : null;
  const completed = completedResults(transcript);
  const state = mandatoryCourseState(student, catalogue);
  const candidates = await Course.find({ _id: { $in: [...state.failedCourses, ...state.unattendedCourses].filter(value => /^[a-f\d]{24}$/i.test(value)) } }).select('code name creditHours').lean();
  const undatedResults = [];
  for (const [ids, outcome] of [[state.failedCourses, 'Failed'], [state.unattendedCourses, 'Unattended']]) {
    for (const id of ids) {
      const course = candidates.find(value => String(value._id) === id) || { _id: id };
      if (!transcript.some(record => record.courseCode === course.code && record.outcome === outcome)) undatedResults.push({ courseCode: course.code || String(course._id), courseName: course.name || 'Unknown course', creditHours: course.creditHours ?? null, outcome, grade: outcome === 'Failed' ? 'F' : 'U' });
    }
  }
  const current = (schedule?.selectedCourses || []).map(record => ({ courseCode: record.courseCode || record.course?.code, courseName: record.courseName || record.course?.name, creditHours: record.creditHours ?? record.course?.creditHours ?? 0 }));
  const done = new Set(completed.map(course => course.courseCode));
  const enrolled = new Set(current.map(course => course.courseCode));
  const remaining = catalogue.filter(course => !course.isDeleted && !done.has(course.code) && !enrolled.has(course.code)).map(course => ({
    courseCode: course.code, courseName: course.name, creditHours: course.creditHours, offeringSeason: course.offeringSeason,
    prerequisites: [...new Set([...(course.prerequisiteCodes || []), ...course.prerequisites.map(prerequisite => prerequisite.code)])],
  }));

  return {
    student: { id: student._id, fullName: student.fullName, studentId: student.studentId, advisor: student.assignedAdvisor, major: student.major, gpa: student.gpa, currentSemester: student.currentSemester, completedHours: completed.reduce((sum, course) => sum + (course.creditHours ?? 0), 0) },
    completed,
    transcript,
    undatedResults,
    current,
    remaining,
    currentTerm: term?.name || null,
    failed: candidates.filter(course => state.failedCourses.includes(String(course._id))),
    unattended: candidates.filter(course => state.unattendedCourses.includes(String(course._id))),
  };
}

export async function getAnnualTranscript(studentId, year, actor) {
  if (!validAcademicYear(year)) throw new ApiError(400, 'Select an academic year in YYYY/YYYY format with consecutive years.');
  const { results } = await getAcademicRecord(actor, studentId);
  const courses = results.filter(row => row.academicYear === year);
  if (!courses.length) throw new ApiError(404, 'No stored transcript exists for that academic year.');
  return courses;
}
