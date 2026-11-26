import User from '../models/User.js';
import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import Schedule from '../models/Schedule.js';
import { registeredCourseState, quoteAdditionalCourses } from '../utils/extraHoursQuote.js';
import { academicResults } from '../utils/academicRecords.js';
import { normalizeOfferingCode as code } from '../utils/offeringValidation.js';
import { referenceId as id, cents, extraHoursStudentRoles, requireActor } from '../utils/advisingRules.js';
import { ApiError } from '../utils/ApiError.js';
import { isProbation, standardCreditAllowance } from '../utils/creditHourRules.js';
import { currentHourPolicy } from './extraHoursLimitService.js';
import { bachelorEligibility, validateCompanionCourses } from './bachelorProjectService.js';
import { checkDeadline } from './academicTermService.js';
export { assessGraduationWithinYear } from './extraHoursLimitService.js';

const active = { coordinatorDecision: { $in: ['Pending', 'Approved'] }, settlementStatus: { $nin: ['Cancelled', 'Refunded'] } };
const courseId = row => id(row.course) || id(row.courseId);

export function requireExtraHoursRequester(actor, student) {
  requireActor(actor, ['Advisor']);
  if (student.role !== 'Advising Student') throw new ApiError(403, 'Extra-hours requests are available only for advising students.');
  if (id(student.assignedAdvisor) !== id(actor)) {
    throw new ApiError(403, 'Only the studentâ€™s advisor can request advising extra hours.');
  }
}

export function assertNormalProjectDraft(student, schedule, term, catalogue) {
  if (!term?.isCurrent || schedule?.scheduleType !== 'Standard' || !['Draft', 'Reopened'].includes(schedule.status)
    || !schedule.selectedCourses.some(row => row.isBachelorProject && ['Winter', 'Spring'].includes(row.bachelorSeason))) {
    throw new ApiError(409, 'Register the Bachelor Project in the current standard draft before requesting or activating accompanying courses.');
  }
  checkDeadline(term, 'advising');
  const eligibility = bachelorEligibility(student, catalogue);
  if (!eligibility.eligible) throw new ApiError(409, eligibility.reason);
}

export async function assessExtraHours({ studentId, termId, courses, excludeRequestId, session = null, requester = null }) {
  const student = await User.findOne({ _id: studentId, role: { $in: extraHoursStudentRoles } }).session(session).lean();
  if (!student) throw new ApiError(404, 'Student not found.');
  if (requester) requireExtraHoursRequester(requester, student);
  const term = await AcademicTerm.findById(termId).session(session).lean();
  if (!term) throw new ApiError(404, 'Academic term not found.');
  const otherRequests = await ExtraHoursRequest.find({ student: studentId, term: termId, ...active,
    ...(excludeRequestId ? { _id: { $ne: excludeRequestId } } : {}) }).session(session).lean();
  const existingRequest = excludeRequestId ? await ExtraHoursRequest.findById(excludeRequestId).select('createdAt').session(session).lean() : null;
  const catalogue = await Course.find({}).session(session).lean();
  const normal = student.role === 'Normal Student';
  const schedule = await Schedule.findOne({ student: studentId, term: termId }).session(session).lean();
  if (normal) assertNormalProjectDraft(student, schedule, term, catalogue);
  const offeringRows = await CourseOffering.find({ term: termId, isPublished: true }).session(session).lean();
  const byId = new Map(catalogue.map(course => [id(course), course]));
  const registered = registeredCourseState(schedule, catalogue);
  const results = academicResults(student, catalogue);
  const passed = new Set(results.filter(row => row.outcome === 'Passed').map(row => code(row.courseCode)));
  const previous = new Set(results.map(row => code(row.courseCode)));
  for (const ref of [...(student.failedCourses || []), ...(student.unattendedCourses || [])]) {
    if (byId.has(id(ref))) previous.add(code(byId.get(id(ref)).code));
  }
  const reserved = new Map();
  for (const request of otherRequests) for (const row of request.requestedCourses) {
    const key = courseId(row) || code(row.courseCode);
    reserved.set(key, row);
  }
  const reservedCodes = new Set([...reserved.values()].map(row => code(row.courseCode)));
  const pendingCourses = new Map();
  const earlierPendingCourses = new Map();
  for (const request of otherRequests.filter(request => !request.isHoursActivated)) {
    for (const row of request.requestedCourses) {
      if (!registered.ids.has(courseId(row)) && !registered.codes.has(code(row.courseCode))) {
        const key = courseId(row) || code(row.courseCode);
        pendingCourses.set(key, row);
        if (!existingRequest || request.createdAt < existingRequest.createdAt
          || (+request.createdAt === +existingRequest.createdAt && id(request) < id(existingRequest))) earlierPendingCourses.set(key, row);
      }
    }
  }
  const activatedHours = otherRequests.filter(request => request.isHoursActivated && request.coordinatorDecision === 'Approved'
    && ['Paid', 'Deferred to Next Installment'].includes(request.settlementStatus)).reduce((sum, request) => sum + Number(request.totalRequestedHours), 0);
  const checks = [];
  const check = (key, label, passed, message) => checks.push({ key, label, passed: Boolean(passed), message });
  check('account', 'Student account', student.isActive, student.isActive ? 'Active student.' : 'The student account is inactive.');
  check('probation', 'Probation eligibility', !isProbation(student), isProbation(student)
    ? 'Probation students (GPA 3.70 or above, or a probation standing) cannot receive extra hours.' : 'The student is not on probation.');
  const ids = courses.map(row => id(row.courseId ?? row.course));
  check('selection', 'Unique course selection', courses.length > 0 && new Set(ids).size === ids.length, 'Select each requested course exactly once.');
  check('scheduleLoad', 'Registered credit hours', Number.isFinite(registered.hours) && registered.hours >= 0, 'The registered course hours must be valid before requesting extra hours.');
  let items = [];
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
    check(`registered:${id(course)}`, `${label}: current registration`, !registered.ids.has(id(course)) && !registered.codes.has(normalized), `${label} is already registered in this term's schedule.`);
    check(`duplicate:${id(course)}`, `${label}: request duplication`, !reserved.has(id(course)) && !reservedCodes.has(normalized), `${label} is already included in another active extra-hours request.`);
    check(`hours:${id(course)}`, `${label}: credit hours`, Number.isFinite(course.creditHours) && course.creditHours > 0, `${label} must have positive valid credit hours.`);
    const repeated = previous.has(normalized);
    check(`repeat:${id(course)}`, `${label}: repeat pricing`, !input.isRepeated || repeated, `${label} can use repeat pricing only with a recorded prior attempt.`);
    const pricePerHour = repeated ? 1000 : 800;
    items.push({ course: course._id, courseCode: course.code, courseName: course.name, creditHours: course.creditHours,
      isRepeated: repeated, pricePerHour, subtotal: cents(course.creditHours * pricePerHour) / 100 });
  }
  const reservedHours = [...pendingCourses.values()].reduce((sum, row) => sum + Number(row.creditHours), 0);
  const selectedCourseHours = items.reduce((sum, row) => sum + row.creditHours, 0);
  if (normal) {
    const selected = new Map(schedule.selectedCourses.filter(row => !row.isBachelorProject).map(row => [courseId(row), row]));
    for (const row of reserved.values()) selected.set(courseId(row), row);
    for (const row of schedule.selectedCourses.filter(row => !row.isBachelorProject)) {
      check(`coverage:${courseId(row)}`, 'Paid accompanying courses', reserved.has(courseId(row)),
        `Remove unapproved course ${row.courseCode} from the draft before requesting accompanying courses.`);
    }
    for (const item of items) {
      check(`duplicate:${courseId(item)}`, 'Unique registration', !schedule.selectedCourses.some(row => courseId(row) === courseId(item)),
        `${item.courseCode} is already registered in the draft.`);
      selected.set(courseId(item), item);
    }
    try { validateCompanionCourses([...selected.values()], catalogue); }
    catch (error) { check('projectCompanions', 'Bachelor Project course limits', false, error.message); }
  }
  const { graduatingWithinYear, standardAllowance, maxAllowed } = normal
    ? { graduatingWithinYear: false, standardAllowance: standardCreditAllowance(student), maxAllowed: 34 }
    : await currentHourPolicy({ student, term, catalogue, session, selectedCourses: [...registered.courses, ...pendingCourses.values(), ...items] });
  const ordinaryHours = registered.hours;
  const projectedTotalHours = ordinaryHours + reservedHours + selectedCourseHours;
  const earlierReservedHours = [...earlierPendingCourses.values()].reduce((sum, row) => sum + Number(row.creditHours), 0);
  // Req 60 separately charges accompanying Bachelor Project courses in full.
  const bachelorProject = registered.courses.some(row => row.isBachelorProject);
  const unusedAllowance = bachelorProject ? 0 : Math.max(0, Math.min(34, standardAllowance + activatedHours) - ordinaryHours - earlierReservedHours);
  items = quoteAdditionalCourses(items, unusedAllowance);
  const requestedHours = Math.round(items.reduce((sum, item) => sum + item.extraCreditHours, 0) * 1000) / 1000;
  const maxExtraHours = Math.max(0, maxAllowed - standardAllowance);
  // Check each selection against the current registration budget independently.
  // Another requested course must not consume that budget to make a fitting
  // course appear to need extra hours. Req 60 companions remain charged in full.
  const registrationRemainingHours = Math.max(0, standardAllowance - ordinaryHours);
  const fittingSelectedCourses = bachelorProject ? [] : items.filter(item => item.creditHours > 0 && item.creditHours <= registrationRemainingHours + 1e-8);
  check('selectedCoursesNeedExtraHours', 'Each selected course requires extra hours', fittingSelectedCourses.length === 0,
    fittingSelectedCourses.length
      ? `${fittingSelectedCourses.map(item => `${item.courseCode} (${item.creditHours} hours)`).join(', ')} may be registered normally within the ${registrationRemainingHours} hours remaining under the ${standardAllowance}-hour standard allowance. Register these through Select Schedule Courses first, then request extra hours for courses that do not fit.`
      : 'No selected course fits individually within the current remaining registration allowance.');
  check('hoursLimit', 'Extra-hour allowance', Number.isFinite(projectedTotalHours) && projectedTotalHours <= maxAllowed,
    `Choose fewer courses. Only ${Math.max(0, maxAllowed - ordinaryHours - reservedHours)} additional course hours are available.`);
  check('aboveStandardAllowance', 'Total exceeds the standard allowance', bachelorProject || projectedTotalHours > standardAllowance,
    `The resulting schedule must exceed the ${standardAllowance}-hour standard allowance to require extra hours. Register courses within that allowance through Select Schedule Courses.`);
  check('extraHoursNeeded', 'Extra hours required', requestedHours > 0,
    'These courses fit within the available allowance. Add them through Select Schedule Courses instead of requesting extra hours.');
  const totalCost = items.reduce((sum, row) => sum + cents(row.subtotal), 0) / 100;
  const assessment = { eligible: checks.every(row => row.passed), checks, probation: isProbation(student), standardAllowance,
    reservedHours, requestedHours, selectedCourseHours, registeredHours:ordinaryHours, activatedExtraHours:activatedHours, unusedAllowance, bachelorProject, plannedOrdinaryHours: ordinaryHours,
    plannedSemesterLoad: projectedTotalHours, projectedTotalHours, maxAllowed, maxExtraHours, graduatingWithinYear,
    graduationBasis: normal ? 'All courses alongside the Bachelor Project are charged as extra hours.'
      : graduatingWithinYear ? 'Remaining catalogue courses fit published offerings, prerequisite order and hour limits within one year.'
      : 'A valid one-year completion plan could not be established from the remaining courses and published terms; the standard allowance plus three-hour limit applies.',
    totalCost, assessedAt: new Date() };
  return { student, term, items, assessment };
}

export function extraHoursErrorMessage(assessment) {
  const failures = assessment.checks.filter(check => !check.passed);
  const failure = failures.find(check => check.key === 'probation') || failures[0];
  if (failure?.key === 'probation') return 'Students on probation cannot request extra hours.';
  return failure?.message || '';
}

export function assertExtraHoursEligible(assessment, status = 400) {
  if (!assessment.eligible) {
    const errors = assessment.checks.filter(check => !check.passed);
    const conflict = errors.some(check => check.key.startsWith('duplicate:') || check.key.startsWith('registered:'));
    throw new ApiError(conflict ? 409 : status, extraHoursErrorMessage(assessment), { eligibility: assessment });
  }
}

export async function lockExtraHoursStudent(student, session) {
  // Serialize concurrent submissions/approvals with each other and draft edits.
  await User.updateOne({ _id: student._id }, { $inc: { __v: 1 } }, { session, timestamps: false });
}
