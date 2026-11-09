import User from '../models/User.js';
import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import ExitExamRequest from '../models/ExitExamRequest.js';
import { academicResults } from '../utils/academicRecords.js';
import { normalizeOfferingCode as code, CORE_CURRICULUM, UNIVERSAL_OFFERING_CODES } from '../utils/offeringValidation.js';
import { referenceId as id, cents } from '../utils/advisingRules.js';
import { ApiError } from '../utils/ApiError.js';
import { isProbation, standardCreditAllowance } from './bachelorProjectService.js';

const active = { coordinatorDecision: { $in: ['Pending', 'Approved'] }, settlementStatus: { $nin: ['Cancelled', 'Refunded'] } };
const courseId = row => id(row.course) || id(row.courseId);

// Establish feasibility from remaining catalogue requirements, published offerings,
// prerequisite order and term budgets. Semester number alone is never evidence.
export function assessGraduationWithinYear({ student, catalogue, terms, offerings, fixedCourses, approvals = [], exitExamCourseIds = [] }) {
  if (!['CS', 'DMET'].includes(student.major) || !terms.length) return false;
  const results = academicResults(student, catalogue);
  const passed = new Set(results.filter(row => row.outcome === 'Passed').map(row => code(row.courseCode)));
  const byId = new Map(catalogue.map(course => [id(course), course]));
  const required = catalogue.filter(course => !course.isDeleted && course.faculty === student.faculty
    && [student.major, 'Both', 'None'].includes(course.major));
  let remaining = required.filter(course => !passed.has(code(course.code)));
  const known = new Set(required.map(course => code(course.code)));
  const requiredCodes = [...Object.entries(CORE_CURRICULUM).filter(([, placement]) => [student.major, 'Both'].includes(placement.major)).map(([name]) => code(name)),
    ...UNIVERSAL_OFFERING_CODES, 'CSEN102', ...(student.major === 'DMET' ? ['DMET502'] : [])];
  if (requiredCodes.some(name => !passed.has(name) && !known.has(name))) return false;
  if (!required.length || remaining.some(course => !Number.isFinite(course.creditHours) || course.creditHours <= 0)) return false;
  const fixed = new Set();
  for (const row of fixedCourses) {
    if (row.isBachelorProject) continue;
    const course = byId.get(courseId(row)) || required.find(item => code(item.code) === code(row.courseCode));
    if (!course) return false;
    fixed.add(id(course));
  }
  const unregistered = remaining.filter(course => !fixed.has(id(course)));
  if (unregistered.length === 1 && exitExamCourseIds.includes(id(unregistered[0]))
    && results.some(result => result.outcome === 'Failed' && code(result.courseCode) === code(unregistered[0].code))) {
    passed.add(code(unregistered[0].code));
    remaining = remaining.filter(course => id(course) !== id(unregistered[0]));
  }
  const limits = terms.map((term, index) => index === 0 ? 34 : Math.min(34, standardCreditAllowance(student)
    + approvals.filter(request => id(request.term) === id(term)).reduce((sum, request) => sum + request.totalRequestedHours, 0)));
  const budget = limits.map(value => Math.round(value * 1000));
  if (remaining.reduce((sum, course) => sum + Math.round(course.creditHours * 1000), 0) > budget.reduce((a, b) => a + b, 0)) return false;
  const byCode = new Map(remaining.map(course => [code(course.code), course]));
  const dependencies = course => [...new Set([...(course.prerequisiteCodes || []).map(code),
    ...(course.prerequisites || []).map(ref => code(byId.get(id(ref))?.code) || `unresolved:${id(ref)}`)].filter(Boolean))];
  const ordered = [], visiting = new Set(), visited = new Set();
  function visit(course) {
    const key = code(course.code);
    if (visiting.has(key)) return false;
    if (visited.has(key)) return true;
    visiting.add(key);
    for (const dependency of dependencies(course)) {
      if (passed.has(dependency)) continue;
      if (!byCode.has(dependency) || !visit(byCode.get(dependency))) return false;
    }
    visiting.delete(key); visited.add(key); ordered.push(course); return true;
  }
  for (const course of [...remaining].sort((a, b) => b.creditHours - a.creditHours)) if (!visit(course)) return false;
  const options = ordered.map(course => terms.flatMap((term, index) => {
    if (fixed.has(id(course)) && index !== 0) return [];
    const offeredInSeason = course.offeringSeason === term.season || course.offeringSeason === 'All'
      || (course.offeringSeason === 'Both' && term.season !== 'Summer');
    return offeredInSeason && offerings.some(offering => id(offering.course) === id(course) && id(offering.term) === id(term)
      && offering.isPublished && offering.eligibleMajorGroups?.some(group => [student.major, 'Both'].includes(group.major))) ? [index] : [];
  }));
  if (options.some(indices => !indices.length)) return false;
  const placements = new Map(), used = terms.map(() => 0), failed = new Set();
  const frontier = ordered.map((_, index) => new Set(ordered.slice(index).flatMap(dependencies)));
  function place(index) {
    if (index === ordered.length) return true;
    const key = `${index}:${used.join(',')}:${[...placements].filter(([name]) => frontier[index].has(name)).map(([name, term]) => `${name}=${term}`).join(',')}`;
    if (failed.has(key)) return false;
    const course = ordered[index], hours = Math.round(course.creditHours * 1000);
    for (const termIndex of options[index]) {
      if (used[termIndex] + hours > budget[termIndex] || dependencies(course).some(dependency => !passed.has(dependency)
        && (placements.get(dependency) === undefined || placements.get(dependency) >= termIndex))) continue;
      used[termIndex] += hours; placements.set(code(course.code), termIndex);
      if (place(index + 1)) return true;
      used[termIndex] -= hours; placements.delete(code(course.code));
    }
    failed.add(key); return false;
  }
  return place(0);
}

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
      && offering.eligibleMajorGroups.some(group => [student.major, 'Both'].includes(group.major) && group.semester === student.currentSemester));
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
  const boundary = new Date(term.termStartDate); boundary.setUTCFullYear(boundary.getUTCFullYear() + 1);
  const terms = await AcademicTerm.find({ termStartDate: { $gte: term.termStartDate }, termEndDate: { $lte: boundary } })
    .sort({ termStartDate: 1, _id: 1 }).limit(3).session(session).lean();
  const futureOfferings = await CourseOffering.find({ term: { $in: terms.map(row => row._id) }, isPublished: true }).session(session).lean();
  const approvals = await ExtraHoursRequest.find({ student: studentId, term: { $in: terms.map(row => row._id) }, coordinatorDecision: 'Approved',
    isHoursActivated: true, settlementStatus: { $in: ['Paid', 'Deferred to Next Installment'] } }).session(session).lean();
  const exams = await ExitExamRequest.find({ student: studentId, status: 'Approved' }).select('course').session(session).lean();
  const graduatingWithinYear = !isProbation(student) && terms.length > 0 && id(terms[0]) === id(term)
    && assessGraduationWithinYear({ student, catalogue, terms, offerings: futureOfferings,
      fixedCourses: [...scheduled, ...reserved.values(), ...items], approvals, exitExamCourseIds: exams.map(exam => id(exam.course)) });
  const standardAllowance = standardCreditAllowance(student), maxAllowed = graduatingWithinYear ? 34 : Math.min(34, standardAllowance + 3);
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
