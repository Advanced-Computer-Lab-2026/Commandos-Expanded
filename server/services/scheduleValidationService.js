import User from '../models/User.js';
import Course from '../models/Course.js';
import Schedule from '../models/Schedule.js';
import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import MandatoryRemovalRequest from '../models/MandatoryRemovalRequest.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import { ApiError } from '../utils/ApiError.js';
import { objectId, bodyFields } from '../utils/adminValidation.js';
import { requireActor, canManageAdvisingSchedule, requireScheduleManager } from '../utils/advisingRules.js';
import { academicResults, mandatoryCourseState } from '../utils/academicRecords.js';
import { normalizeOfferingCode as code } from '../utils/offeringValidation.js';
import { slotAllowsMajor, effectiveSlotMajor } from '../utils/slotMajor.js';
import { requiredSlotCount } from '../utils/courseSlotRequirements.js';
import { creditAllowance, bachelorEligibility, validateCompanionCourses } from './bachelorProjectService.js';
import { currentHourPolicy } from './extraHoursLimitService.js';
import { checkDeadline, assertTermEditable, deadlineAvailability } from './academicTermService.js';

const id = value => String(value?._id ?? value ?? '');
const round = value => Math.round(value * 1e6) / 1e6;
const components = ['lecture', 'tutorial', 'lab'];
const days = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const editableStatuses = ['Draft', 'Reopened', 'Ready for Student Review'];

export function requireValidationStaff(actor) {
  requireActor(actor, ['Advisor', 'Coordinator']);
  if (actor.isActive === false || (actor.role === 'Advisor' && actor.isAdvisingActive === false)) {
    throw new ApiError(403, 'This staff account is not available for advising.');
  }
}

export function draftRevision(body) {
  const input = bodyFields(body, ['expectedVersion']);
  if (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1) {
    throw new ApiError(400, 'The current draft version is required.');
  }
  return input.expectedVersion;
}

// Shared by the read/check endpoints and the final transition. Every lookup in
// a transition uses its transaction session rather than a cached validation.
export async function loadValidationContext(actor, studentId, session = null, { editDraft = false } = {}) {
  requireValidationStaff(actor);
  const student = await User.findOne({ _id: objectId(studentId), role: 'Advising Student' })
    .select('fullName studentId role isActive assignedAdvisor major faculty currentSemester gpa academicStanding academicResults completedCourses failedCourses unattendedCourses')
    .session(session).lean();
  if (!student) throw new ApiError(404, 'Advising student not found.');
  if (session) {
    // Draft editing is shared by active Advisors and Coordinators. Lifecycle
    // transitions retain the assigned-advisor restriction by default.
    if (!editDraft) requireScheduleManager(actor, student);
    await User.updateOne({ _id: student._id }, { $inc: { __v: 1 } }, { session, timestamps: false });
  }
  const terms = await AcademicTerm.find({ isCurrent: true }).limit(2).session(session).lean();
  if (terms.length !== 1) throw new ApiError(409, 'Exactly one current academic term must be configured.');
  const term = terms[0];
  const schedule = await Schedule.findOne({ student: student._id, term: term._id, scheduleType: 'Advising' }).session(session);
  if (!schedule) throw new ApiError(404, 'Advising draft schedule not found.');
  if (!editableStatuses.includes(schedule.status)) throw new ApiError(409, 'This schedule is no longer an editable advising draft.');
  const courses = await Course.find().session(session).lean();
  const offerings = await CourseOffering.find({ term: term._id }).session(session).lean();
  const removals = await MandatoryRemovalRequest.find({ student: student._id, term: term._id, status: 'Approved' }).session(session).lean();
  const approvals = await ExtraHoursRequest.find({ student: student._id, term: term._id, coordinatorDecision: 'Approved',
    isHoursActivated: true, settlementStatus: { $in: ['Paid', 'Deferred to Next Installment'] } }).session(session).lean();
  const hourPolicy = await currentHourPolicy({ student, term, selectedCourses: schedule.selectedCourses, catalogue: courses, session });
  return { student, term, schedule, courses, offerings, removals, approvals, hourPolicy,
    canManageSchedule: canManageAdvisingSchedule(actor, student) };
}

export function inspectDraft(ctx) {
  const { student, term, schedule, courses, offerings, removals, approvals } = ctx;
  const issues = [], seenIssues = new Set();
  const add = (kind, message, courseId = null, slotId = null) => {
    const key = JSON.stringify([kind, message, courseId, slotId]);
    if (!seenIssues.has(key)) { seenIssues.add(key); issues.push({ code: kind, message, courseId, slotId }); }
  };
  const byId = new Map(courses.map(c => [id(c), c]));
  const byCode = new Map(courses.map(c => [code(c.code), c]));
  const results = academicResults(student, courses);
  const passedCodes = new Set(results.filter(r => r.outcome === 'Passed').map(r => code(r.courseCode || byId.get(id(r.courseId))?.code)));
  const passedIds = new Set(results.filter(r => r.outcome === 'Passed').map(r => id(r.courseId)));
  const removed = new Set(removals.map(r => id(r.course)));
  const mandatory = mandatoryCourseState(student, courses);
  const required = new Set([...mandatory.failedCourses, ...mandatory.unattendedCourses]);
  for (const result of results.filter(r => ['Failed', 'Unattended'].includes(r.outcome))) {
    const course = byId.get(id(result.courseId)) || byCode.get(code(result.courseCode));
    if (passedCodes.has(code(result.courseCode)) || (course && passedIds.has(id(course)))) continue;
    if (course) required.add(id(course));
    else add('UNRESOLVED_MANDATORY_COURSE', `Mandatory course ${result.courseCode || result.courseId || 'Unknown'} is missing from the catalogue.`);
  }
  const selected = schedule.selectedCourses || [], slots = schedule.assignedSlots || [];
  const selectedIds = new Set(selected.filter(r => !r.isBachelorProject).map(r => id(r.course)));
  for (const requiredId of required) {
    const course = byId.get(requiredId);
    if (removed.has(requiredId) || passedIds.has(requiredId) || (course && passedCodes.has(code(course.code)))) continue;
    if (!selectedIds.has(requiredId)) add('MISSING_MANDATORY_COURSE', `Register mandatory course ${course?.code || requiredId}, or obtain an approved removal.`, requiredId);
  }
  if (!selected.length) add('EMPTY_SCHEDULE', 'Select the required courses before marking the schedule ready for review.');
  if (!student.isActive) add('INACTIVE_STUDENT', 'The student account is inactive.');

  const probation = student.gpa >= 3.7 || student.academicStanding === 'Probation';
  const activeApprovals = probation ? [] : approvals;
  const approvedByCourse = new Map();
  let requestedExtra = 0;
  for (const approval of activeApprovals) {
    if (!Number.isFinite(approval.totalRequestedHours) || approval.totalRequestedHours <= 0) continue;
    requestedExtra += approval.totalRequestedHours;
    for (const row of approval.requestedCourses || []) {
      const course = byId.get(id(row.course)) || byCode.get(code(row.courseCode));
      if (course && Number.isFinite(row.creditHours) && row.creditHours > 0) {
        approvedByCourse.set(id(course), Math.max(approvedByCourse.get(id(course)) || 0, Math.min(row.creditHours, course.creditHours)));
      }
    }
  }
  const baseAllowance = creditAllowance(student);
  const approvedExtraHours = round(Math.max(0, Math.min(34 - baseAllowance, requestedExtra,
    [...approvedByCourse.values()].reduce((sum, h) => sum + h, 0))));
  let totalHours = 0, selectedApprovalCoverage = 0;
  const seenCourses = new Set();
  const offeringById = new Map(offerings.map(o => [id(o), o]));
  const referencedCourseIds = new Set(required);
  const referencedOfferingIds = new Set();
  for (const row of selected) {
    if (row.isBachelorProject) continue; // A project registration has no weekly slots.
    const courseId = id(row.course), course = byId.get(courseId), label = row.courseCode || course?.code || courseId || 'Unknown course';
    referencedCourseIds.add(courseId);
    if (seenCourses.has(courseId)) add('DUPLICATE_COURSE', `${label} is registered more than once.`, courseId);
    seenCourses.add(courseId);
    if (!Number.isFinite(row.creditHours) || row.creditHours <= 0) add('INVALID_CREDIT_HOURS', `${label} has invalid registered credit hours.`, courseId);
    else { totalHours += row.creditHours; selectedApprovalCoverage += Math.min(row.creditHours, approvedByCourse.get(courseId) || 0); }
    if (!course || course.isDeleted) { add('UNAVAILABLE_COURSE', `${label} has no available catalogue record.`, courseId); continue; }
    const missing = [
      ...(course.prerequisites || []).filter(p => !passedIds.has(id(p)) && !passedCodes.has(code(byId.get(id(p))?.code))).map(p => byId.get(id(p))?.code || id(p)),
      ...(course.prerequisiteCodes || []).filter(p => !passedCodes.has(code(p))),
    ];
    if (missing.length) add('UNMET_PREREQUISITES', `${label}: unmet prerequisites: ${[...new Set(missing)].join(', ')}.`, courseId);
    const published = offerings.filter(o => id(o.course) === courseId && o.isPublished && o.season === term.season && o.academicYear === term.academicYear);
    if (!published.length) add('UNPUBLISHED_OFFERING', `${label} has no published offering in the current term.`, courseId);
    const courseSlots = slots.filter(s => id(s.course) === courseId);
    for (const component of components) {
      const assigned = courseSlots.filter(s => s.componentType === component);
      const required = requiredSlotCount(course, component);
      if (assigned.length < required) add('MISSING_REQUIRED_SLOT', `${label}: requires ${required} ${component} slot(s); ${assigned.length} assigned.`, courseId);
      if (assigned.length > required) add('EXCESS_COMPONENT_SLOTS', `${label}: requires ${required} ${component} slot(s); ${assigned.length} assigned.`, courseId);
    }
    if (row.extraHoursRequest && !activeApprovals.some(a => id(a) === id(row.extraHoursRequest)
      && a.requestedCourses.some(c => id(c.course) === courseId && c.creditHours >= row.creditHours))) {
      add('UNAPPROVED_EXTRA_HOURS', `${label} is linked to extra hours that are not approved and activated.`, courseId);
    }
  }
  const seenSlots = new Set();
  for (const slot of slots) {
    const courseId = id(slot.course), slotId = id(slot.slotId), course = byId.get(courseId);
    const label = course?.code || courseId || 'Unknown course';
    const offering = offeringById.get(id(slot.courseOffering));
    referencedOfferingIds.add(id(slot.courseOffering));
    if (!selectedIds.has(courseId)) add('ORPHAN_SLOT', `${label}: an assigned slot belongs to an unregistered course.`, courseId, slotId);
    const slotKey = id(slot.courseOffering) + ':' + slotId;
    if (seenSlots.has(slotKey)) add('DUPLICATE_SLOT', `${label}: the same slot is assigned more than once.`, courseId, slotId);
    seenSlots.add(slotKey);
    if (!components.includes(slot.componentType) || !days.includes(slot.day) || !time.test(slot.startTime || '')
      || !time.test(slot.endTime || '') || slot.startTime >= slot.endTime || !slot.room?.trim() || !slot.groupNumber?.trim()) {
      add('INVALID_SLOT', `${label}: an assigned slot has missing or invalid meeting details.`, courseId, slotId);
    }
    const live = offering?.slots.find(s => id(s) === slotId);
    if (!offering || id(offering.course) !== courseId || !offering.isPublished || offering.season !== term.season || offering.academicYear !== term.academicYear || !live) {
      add('UNAVAILABLE_SLOT', `${label}: an assigned slot is missing or is not in a published offering for this term.`, courseId, slotId);
      if (!offering || id(offering.course) !== courseId || !live) continue;
    }
    if (['componentType', 'day', 'startTime', 'endTime', 'room', 'groupNumber'].some(key => slot[key] !== live[key])
      || (slot.componentType !== 'lecture' && (slot.tutorialNumber || '') !== (live.tutorialNumber || ''))) {
      add('STALE_SLOT', `${label}: the assigned ${slot.componentType} details no longer match the offering. Reassign the slot.`, courseId, slotId);
    }
    if (student.major ? !slotAllowsMajor(live, student.major, offering.eligibleMajorGroups)
      : effectiveSlotMajor(live, offering.eligibleMajorGroups) !== 'Both') {
      add('INELIGIBLE_SLOT', `${label}: the assigned slot does not allow the student's major.`, courseId, slotId);
    }
    // A full slot is valid for an already assigned student. Never allocate or
    // release a seat while merely validating or changing the review status.
    const paymentAddition = selected.some(row => id(row.course) === courseId && row.extraHoursRequest);
    if (slot.capacityReserved === false || (paymentAddition && slot.capacityReserved !== true)
      || !Number.isInteger(live.maxCapacity) || live.maxCapacity < 1 || !Number.isInteger(live.assignedStudentCount)
      || live.assignedStudentCount < 1 || !Number.isInteger(live.remainingCapacity) || live.remainingCapacity < 0
      || live.assignedStudentCount + live.remainingCapacity !== live.maxCapacity) {
      add('CAPACITY_ISSUE', `${label}: assigned slot capacity is exceeded, inconsistent, or has no recorded reservation.`, courseId, slotId);
    }
  }
  for (let a = 0; a < slots.length; a++) for (let b = a + 1; b < slots.length; b++) {
    const first = slots[a], second = slots[b];
    if (first.day === second.day && first.startTime < second.endTime && second.startTime < first.endTime) {
      add('TIMETABLE_CLASH', `${byId.get(id(first.course))?.code || 'Course'} ${first.componentType} overlaps ${byId.get(id(second.course))?.code || 'course'} ${second.componentType} on ${first.day}.`);
    }
  }
  const projects = selected.filter(r => r.isBachelorProject);
  if (projects.length) {
    if (projects.length > 1) add('DUPLICATE_PROJECT', 'The bachelor project is registered more than once.');
    const eligibility = bachelorEligibility(student, courses);
    if (!eligibility.eligible) add('BACHELOR_PROJECT_RULE', eligibility.reason);
    if (projects.some(p => !['Winter', 'Spring'].includes(p.bachelorSeason) || p.creditHours !== 0)) {
      add('BACHELOR_PROJECT_RULE', 'The bachelor project needs a Winter or Spring season and must carry zero taught-course credit hours.');
    } else if (projects.some(p => p.bachelorSeason !== term.season)) {
      add('BACHELOR_PROJECT_RULE', `The registered Bachelor Project season does not match the ${term.season} draft. Remove the project and register it in the correct term.`);
    }
    try { validateCompanionCourses(selected, courses); } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      add('BACHELOR_PROJECT_RULE', error.message);
    }
    for (const row of selected.filter(r => !r.isBachelorProject)) if ((approvedByCourse.get(id(row.course)) || 0) < row.creditHours) {
      add('UNAPPROVED_EXTRA_HOURS', `${row.courseCode}: accompanying bachelor-project courses require approved and activated extra hours.`, id(row.course));
    }
  }
  totalHours = round(totalHours);
  const allowedHours = round(Math.min(baseAllowance + approvedExtraHours, ctx.hourPolicy?.maxAllowed ?? 34));
  const coverage = round(selectedApprovalCoverage);
  const uncoveredHours = round(totalHours - baseAllowance - coverage);
  if (totalHours > allowedHours) {
    add('CREDIT_HOUR_LIMIT', `Registered hours (${totalHours}) exceed the allowed maximum of ${allowedHours}.`);
  } else if (uncoveredHours > 0) {
    const approvedUnregisteredCourses = [...approvedByCourse.keys()]
      .filter(courseId => !selectedIds.has(courseId))
      .map(courseId => byId.get(courseId).code)
      .sort();
    const otherApprovals = approvedUnregisteredCourses.length
      ? ` Approved extra hours for unregistered courses: ${approvedUnregisteredCourses.join(', ')}.` : '';
    add('CREDIT_HOUR_LIMIT', `The selected courses need ${uncoveredHours} more approved extra credit hours. Of the ${round(totalHours - baseAllowance)} hours above the base allowance of ${baseAllowance}, ${coverage} are covered by approvals for the selected courses.${otherApprovals}`);
  }
  for (const courseId of selectedIds) for (const prerequisite of byId.get(courseId)?.prerequisites || []) referencedCourseIds.add(id(prerequisite));
  return { issues, budget: { baseAllowance, approvedExtraHours, allowedHours, totalRegisteredHours: totalHours,
    remainingCreditHours: round(Math.max(0, allowedHours - totalHours)) }, referencedCourseIds, referencedOfferingIds };
}

export function validationResult(ctx, checked) {
  let availability = deadlineAvailability(ctx.term, 'advising');
  try { assertTermEditable(ctx.term); } catch (error) { availability = { allowed: false, reason: error.message }; }
  if (!ctx.student.isActive) availability = { allowed: false, reason: 'The student account is inactive.' };
  return { studentId: id(ctx.student), termId: id(ctx.term), scheduleId: id(ctx.schedule),
    status: ctx.schedule.status, version: ctx.schedule.version, valid: checked.issues.length === 0,
    issues: checked.issues, validationIssues: checked.issues.map(i => i.message), budget: checked.budget, availability,
    permissions: { canManageSchedule: ctx.canManageSchedule } };
}

export async function getDraftValidation(actor, studentId) {
  const ctx = await loadValidationContext(actor, studentId);
  return validationResult(ctx, inspectDraft(ctx));
}

export async function validateDraftSchedule(actor, studentId, body) {
  requireValidationStaff(actor);
  const version = draftRevision(body);
  return Schedule.db.transaction(async session => {
    const ctx = await loadValidationContext(actor, studentId, session);
    checkDeadline(ctx.term, 'advising'); assertTermEditable(ctx.term);
    if (ctx.schedule.version !== version) throw new ApiError(409, 'The draft changed. Refresh before validating.');
    const checked = inspectDraft(ctx);
    ctx.schedule.validationIssues = checked.issues.map(i => i.message);
    ctx.schedule.increment();
    await ctx.schedule.save({ session });
    return validationResult(ctx, checked);
  });
}
