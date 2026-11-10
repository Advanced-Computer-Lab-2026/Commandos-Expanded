import User from '../models/User.js';
import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import { academicResults } from '../utils/academicRecords.js';
import { normalizeOfferingCode as code } from '../utils/offeringValidation.js';
import { referenceId as id, cents } from '../utils/advisingRules.js';
import { ApiError } from '../utils/ApiError.js';
import { validateCompanionCourses } from './bachelorProjectService.js';
import { isProbation } from '../utils/creditHourRules.js';
import { currentHourPolicy } from './extraHoursLimitService.js';
export { assessGraduationWithinYear } from './extraHoursLimitService.js';

const active = { coordinatorDecision: { $in: ['Pending', 'Approved'] }, settlementStatus: { $nin: ['Cancelled', 'Refunded'] } };
const courseId = row => id(row.course) || id(row.courseId);

export async function assessExtraHours({ studentId, termId, courses, excludeRequestId, session = null }) {
  const student = await User.findOne({ _id: studentId, role: 'Advising Student' }).session(session).lean();
  if (!student) throw new ApiError(404, 'Advising student not found.');
  const term = await AcademicTerm.findById(termId).session(session).lean();
  if (!term) throw new ApiError(404, 'Academic term not found.');
  const schedule = await Schedule.findOne({ student: studentId, term: termId }).session(session).lean();
  const otherRequests = await ExtraHoursRequest.find({ student: studentId, term: termId, ...active,
    ...(excludeRequestId ? { _id: { $ne: excludeRequestId } } : {}) }).session(session).lean();
  const catalogue = await Course.find({}).session(session).lean();
  const offeringRows = await CourseOffering.find({ term: termId, isPublished: true }).session(session).lean();
  const byId = new Map(catalogue.map(course => [id(course), course]));
  const results = academicResults(student, catalogue);
  const passed = new Set(results.filter(row => row.outcome === 'Passed').map(row => code(row.courseCode)));
  const previous = new Set(results.map(row => code(row.courseCode)));
  for (const ref of [...(student.failedCourses || []), ...(student.unattendedCourses || [])]) {
    if (byId.has(id(ref))) previous.add(code(byId.get(id(ref)).code));
  }
  const scheduled = schedule?.selectedCourses || [];
  const scheduledIds = new Set(scheduled.map(courseId)), scheduledCodes = new Set(scheduled.map(row => code(row.courseCode)));
  const reserved = new Map();
  for (const request of otherRequests) for (const row of request.requestedCourses) {
    const key = courseId(row) || code(row.courseCode);
    if (!scheduledIds.has(courseId(row)) && !scheduledCodes.has(code(row.courseCode))) reserved.set(key, row);
  }
  const reservedCodes = new Set([...reserved.values()].map(row => code(row.courseCode)));
  const checks = [];
  const check = (key, label, passed, message) => checks.push({ key, label, passed: Boolean(passed), message });
  check('scheduleState', 'Schedule editability', !schedule || schedule.status !== 'Processed', 'A processed schedule must be reopened with a reason before requesting or approving extra hours.');
  check('account', 'Student account', student.isActive, student.isActive ? 'Active advising student.' : 'The student account is inactive.');
  check('probation', 'Probation eligibility', !isProbation(student), isProbation(student)
    ? 'Probation students (GPA 3.70 or above, or a probation standing) cannot receive extra hours.' : 'The student is not on probation.');
  const ids = courses.map(row => id(row.courseId ?? row.course));
  check('selection', 'Unique course selection', courses.length > 0 && new Set(ids).size === ids.length, 'Select each requested course exactly once.');
  const items = [];
  for (const input of courses) {
    const course = byId.get(id(input.courseId ?? input.course));
    if (!course) { check(`course:${id(input.courseId ?? input.course)}`, 'Catalogue course', false, 'A requested course is no longer in the catalogue.'); continue; }
    const label = course.code, normalized = code(course.code);
    const offered = !course.isDeleted && offeringRows.some(offering => id(offering.course) === id(course)
      && offering.eligibleMajorGroups.some(group => [student.major, 'Both'].includes(group.major) && group.semester <= student.currentSemester));
    check(`offering:${id(course)}`, `${label}: offering eligibility`, offered && course.faculty === student.faculty
      && [student.major, 'Both', 'None'].includes(course.major), `${label} must have a published offering for the student's major and semester.`);
    const dependencies = [...(course.prerequisiteCodes || []).map(code), ...(course.prerequisites || []).map(ref => code(byId.get(id(ref))?.code))];
    check(`prerequisites:${id(course)}`, `${label}: prerequisites`, dependencies.every(value => value && passed.has(value)), `${label} requires all prerequisites to be completed.`);
    check(`completed:${id(course)}`, `${label}: remaining course`, !passed.has(normalized), `${label} must not already be completed.`);
    check(`duplicate:${id(course)}`, `${label}: schedule/request duplication`, !scheduledIds.has(id(course)) && !scheduledCodes.has(normalized)
      && !reserved.has(id(course)) && !reservedCodes.has(normalized), `${label} must not already be scheduled or reserved by another active extra-hours request.`);
    check(`hours:${id(course)}`, `${label}: credit hours`, Number.isFinite(course.creditHours) && course.creditHours > 0, `${label} must have positive valid credit hours.`);
    const repeated = previous.has(normalized);
    check(`repeat:${id(course)}`, `${label}: repeat pricing`, !input.isRepeated || repeated, `${label} can use repeat pricing only with a recorded prior attempt.`);
    const pricePerHour = repeated ? 1000 : 800;
    items.push({ course: course._id, courseCode: course.code, courseName: course.name, creditHours: course.creditHours,
      isRepeated: repeated, pricePerHour, subtotal: cents(course.creditHours * pricePerHour) / 100 });
  }
  const scheduledHours = scheduled.reduce((sum, row) => sum + Number(row.creditHours), 0);
  const reservedHours = [...reserved.values()].reduce((sum, row) => sum + Number(row.creditHours), 0);
  const requestedHours = items.reduce((sum, row) => sum + row.creditHours, 0);
  const totalCost = items.reduce((sum, row) => sum + cents(row.subtotal), 0) / 100;
  if (scheduled.some(row => row.isBachelorProject)) {
    try { validateCompanionCourses([...scheduled, ...reserved.values(), ...items], catalogue); }
    catch (error) {
      if (!(error instanceof ApiError)) throw error;
      check('projectCompanions', 'Bachelor-project companion limits', false, error.message);
    }
  }
  const { graduatingWithinYear, standardAllowance, maxAllowed } = await currentHourPolicy({ student, term, catalogue, session, selectedCourses: [...scheduled, ...reserved.values(), ...items] });
  const projectedTotalHours = scheduledHours + reservedHours + requestedHours;
  check('hoursLimit', 'Projected term hours', Number.isFinite(projectedTotalHours) && projectedTotalHours <= maxAllowed,
    `Projected term total: ${projectedTotalHours} hours; maximum: ${maxAllowed} hours.`);
  const assessment = { eligible: checks.every(row => row.passed), checks, probation: isProbation(student), standardAllowance,
    scheduledHours, reservedHours, requestedHours, projectedTotalHours, maxAllowed, graduatingWithinYear,
    graduationBasis: graduatingWithinYear ? 'Remaining catalogue courses fit published offerings, prerequisite order and hour limits within one year.'
      : 'A valid one-year completion plan could not be established from the remaining courses and published terms; the standard allowance plus three-hour limit applies.',
    totalCost, assessedAt: new Date() };
  return { student, term, items, assessment };
}

export function assertExtraHoursEligible(assessment, status = 400) {
  if (!assessment.eligible) {
    const errors = assessment.checks.filter(check => !check.passed);
    const conflict = errors.some(check => check.key.startsWith('duplicate:'));
    throw new ApiError(conflict ? 409 : status, errors.map(check => check.message).join(' '), { eligibility: assessment });
  }
}

export async function lockExtraHoursStudent(student, session) {
  // Serialize concurrent submissions/approvals with each other and draft edits.
  await User.updateOne({ _id: student._id }, { $inc: { __v: 1 } }, { session, timestamps: false });
}
