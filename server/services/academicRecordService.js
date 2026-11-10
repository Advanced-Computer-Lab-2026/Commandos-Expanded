import User from '../models/User.js';
import Course from '../models/Course.js';
import { ApiError } from '../utils/ApiError.js';
import { transcriptTarget } from '../utils/advisingRules.js';
import { academicResults } from '../utils/academicRecords.js';

export async function getAcademicRecord(actor, id, { session = null } = {}) {
  const target = transcriptTarget(actor, id === undefined ? undefined : String(id));
  // Coordinators may review both student types; other viewers retain advising-only access.
  const allowedRoles = actor.role === 'Coordinator' ? ['Normal Student', 'Advising Student'] : ['Advising Student'];
  const student = await User.findOne({ _id: target, role: { $in: allowedRoles } })
    .select('fullName studentId assignedAdvisor major faculty currentSemester gpa completedCourses academicResults failedCourses unattendedCourses')
    .populate('assignedAdvisor', 'fullName email')
    .populate('academicResults.course completedCourses.course', 'code name creditHours').session(session).lean();
  if (!student) throw new ApiError(404, actor.role === 'Coordinator' ? 'Student not found.' : 'Advising student not found.');
  const codes = [...new Set([...(student.academicResults ?? []), ...(student.completedCourses ?? [])]
    .filter(row => !row.course?.code).map(row => row.courseCode).filter(Boolean))];
  const courses = codes.length ? await Course.find({ code: { $in: codes } }).select('code name creditHours').session(session).lean() : [];
  return { student, results: academicResults(student, courses) };
}
