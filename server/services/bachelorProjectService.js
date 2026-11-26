import { creditAllowance, standardCreditAllowance, isProbation } from '../utils/creditHourRules.js';
export { creditAllowance, standardCreditAllowance, isProbation } from '../utils/creditHourRules.js';
import { currentHourPolicy } from './extraHoursLimitService.js';
import mongoose from 'mongoose';
import { notifyCoordinators } from './coordinatorNotificationService.js';
import User from '../models/User.js';
import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import ActivityLog from '../models/ActivityLog.js';
import CourseOffering from '../models/CourseOffering.js';
import MandatoryRemovalRequest from '../models/MandatoryRemovalRequest.js';
import { ApiError } from '../utils/ApiError.js';
import { objectId, bodyFields, enumeration } from '../utils/adminValidation.js';
import { requireActor, canManageAdvisingSchedule, requireScheduleManager } from '../utils/advisingRules.js';
import { academicResults, mandatoryCourseState } from '../utils/academicRecords.js';
import { CORE_CURRICULUM, normalizeOfferingCode, normalizeOfferingMajor, defaultOfferingGroups } from '../utils/offeringValidation.js';
import { checkDeadline, assertTermEditable, deadlineAvailability } from './academicTermService.js';
import { slotAllowsMajor, effectiveSlotMajor } from '../utils/slotMajor.js';
import { inspectDraft } from './scheduleValidationService.js';
import { requiredSlotCount, requiredCourseSlots } from '../utils/courseSlotRequirements.js';

// Keep season intentions independent of draft creation, without changing the shared User schema.
const selectionSchema = new mongoose.Schema({
  _id: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  season: { type: String, enum: ['Winter', 'Spring'], required: true },
  version: { type: Number, default: 1 },
  selectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
export const BachelorProjectSelection = mongoose.models.BachelorProjectSelection
  || mongoose.model('BachelorProjectSelection', selectionSchema);
const seasons = ['Winter', 'Spring'];
const english = ['AS102', 'SM101', 'CPS402', 'RPW401'];
const ref = value => String(value?._id ?? value ?? '');
const norm = normalizeOfferingCode;
const isProject = row => row.isBachelorProject === true;
const isEditableProjectDraft = schedule =>
  schedule?.scheduleType === 'Advising'
  && ['Draft', 'Reopened'].includes(schedule.status);
const allowsStudent = (slot, offering, student) => student.major
  ? slotAllowsMajor(slot, student.major, offering.eligibleMajorGroups)
  : effectiveSlotMajor(slot, offering.eligibleMajorGroups) === 'Both';
// Legacy payment activation copied meetings without reserving them. Ordinary
// legacy editor assignments retain their historical reservation semantics.
const ownsSeat = (schedule, slot) => slot.capacityReserved === true || (slot.capacityReserved !== false
  && !schedule.selectedCourses.some(row => ref(row.course) === ref(slot.course) && row.extraHoursRequest));

function staff(actor) {
  requireActor(actor, ['Advisor', 'Coordinator']);
  if (actor.role === 'Advisor' && actor.isAdvisingActive === false) throw new ApiError(403, 'This advisor is not on the active roster.');
}
export function bachelorEligibility(student, courses) {
  if (!['CS', 'DMET'].includes(student.major)) return { eligible: false, reason: 'Declare a CS or DMET major before registering the bachelor project.' };
  const results = academicResults(student, courses);
  const passed = new Set(results.filter(r => r.outcome === 'Passed').map(r => norm(r.courseCode)));
  const state = mandatoryCourseState(student, courses);
  const failed = new Set(state.failedCourses.map(ref));
  const failedCodes = new Set(results.filter(r => r.outcome === 'Failed' && !passed.has(norm(r.courseCode))).map(r => norm(r.courseCode)));
  const missingEnglish = english.filter(code => !passed.has(code));
  const requiredCodes = [...new Set([
    ...Object.entries(CORE_CURRICULUM).filter(([, placement]) => placement.semester <= 6 && [student.major, 'Both'].includes(placement.major)).map(([code]) => code),
    'CSEN102', 'EDPT201', 'ENGD301', 'DE101', 'DE202', 'DE303', 'DE404',
    ...(student.major === 'DMET' ? ['DMET502'] : []),
  ])];
  const early = requiredCodes.map(code => courses.find(course => norm(course.code) === code) || { code });
  const missing = early.filter(course => !passed.has(norm(course.code)));
  const allMissingFailed = missing.every(course => failed.has(ref(course)) || failedCodes.has(norm(course.code)));
  const eligible = missingEnglish.length === 0 && (missing.length === 0 || (missing.length <= 2 && allMissingFailed));
  return { eligible, missingEnglish, outstandingEarlyCourses: missing.map(c => c.code),
    reason: eligible ? 'Eligible under the bachelor-project completion rules.'
      : missingEnglish.length ? 'Complete all English courses, including RPW, before registering the bachelor project.'
        : 'Complete semesters 1–6. Only one or two outstanding failed courses are permitted; missing or unattended courses do not qualify for that exception.' };
}
function publicSchedule(schedule, courses = []) {
  if (!schedule) return null;
  return { id: schedule._id, term: schedule.term, status: schedule.status, version: schedule.version,
    studyGroup: schedule.studyGroup || null, tutorialNumber: schedule.tutorialNumber || null,
    assignedSlots: schedule.assignedSlots.map(slot => {
      const selected = schedule.selectedCourses.find(row => ref(row.course) === ref(slot.course));
      const course = courses.find(row => ref(row) === ref(slot.course));
      return { _id: slot._id, slotId: slot.slotId, courseOffering: slot.courseOffering, course: slot.course, componentType: slot.componentType,
        groupNumber: slot.groupNumber, tutorialNumber: slot.tutorialNumber, day: slot.day, startTime: slot.startTime,
        endTime: slot.endTime, room: slot.room, courseCode: selected?.courseCode || course?.code,
        courseName: selected?.courseName || course?.name };
    }),
    selectedCourses: schedule.selectedCourses.map(row => ({ id: row._id, courseId: row.course || null, isMandatory: row.isMandatory === true, courseCode: row.courseCode, courseName: row.courseName,
      creditHours: row.creditHours, isBachelorProject: row.isBachelorProject, bachelorSeason: row.bachelorSeason })),
    totalRegisteredHours: schedule.totalRegisteredHours, allowedCreditHours: schedule.allowedCreditHours, remainingCreditHours: schedule.remainingCreditHours, extraCreditHours: schedule.extraCreditHours };
}
async function context(actor, studentId, session = null, { editDraft = false } = {}) {
  staff(actor);
  const student = await User.findOne({ _id: objectId(studentId), role: 'Advising Student' })
    .select('fullName studentId role isActive assignedAdvisor faculty major currentSemester gpa academicStanding academicResults completedCourses failedCourses unattendedCourses completedHours')
    .session(session).lean();
  if (!student) throw new ApiError(404, 'Advising student not found.');
  if (session) {
    if (!editDraft) requireScheduleManager(actor, student);
    // Serialize schedule mutations against concurrent student changes.
    await User.updateOne({ _id: student._id }, { $inc: { __v: 1 } }, { session, timestamps: false });
  }
  const terms = await AcademicTerm.find({ isCurrent: true }).limit(2).session(session).lean();
  const selection = await BachelorProjectSelection.findById(student._id).session(session).lean();
  const courses = await Course.find().session(session).lean();
  const term = terms.length === 1 ? terms[0] : null;
  const schedule = term ? await Schedule.findOne({ student: student._id, term: term._id }).session(session) : null;
  const eligibility = bachelorEligibility(student, courses);
  let availability = !term ? { allowed: false, reason: terms.length > 1 ? 'Multiple current terms are configured. Ask the administrator to select one.' : 'No current academic term is configured.' }
    : deadlineAvailability(term, 'advising');
  if (term) {
    try { assertTermEditable(term); } catch (error) { availability = { allowed: false, reason: error.message }; }
  }
  if (!student.isActive) availability = { allowed: false, reason: 'This student account is inactive.' };
  const value = { permissions: { canEditDraft: student.role === 'Advising Student', canManageSchedule: canManageAdvisingSchedule(actor, student) }, student: { id: student._id, fullName: student.fullName, studentId: student.studentId },
    eligibility, selection: selection ? { season: selection.season, version: selection.version } : { season: null, version: 0 },
    term: term ? { id: term._id, name: term.name, season: term.season } : null,
    availability, schedule: publicSchedule(schedule, courses) };
  return { value, student, term, selection, schedule, courses };
}
export async function getBachelorProjectContext(actor, studentId) {
  const ctx = await context(actor, studentId);
  if (!ctx.schedule && ctx.term) return courseSelectionContext({ ...ctx, schedule: { scheduleType: 'Advising', status: 'Draft', selectedCourses: [], assignedSlots: [] } });
  return ctx.schedule?.scheduleType === 'Advising' ? courseSelectionContext(ctx) : { ...ctx.value, projectRegistration: await projectRegistrationAvailability(ctx) };
}
function editable(ctx) {
  if (!ctx.value.availability.allowed) throw new ApiError(409, ctx.value.availability.reason);
  checkDeadline(ctx.term, 'advising');
  assertTermEditable(ctx.term);
}
function projectScheduleBlock(ctx) {
  if (!ctx.value.schedule) return 'Create an advising draft before adding the Bachelor Project.';
  return isEditableProjectDraft(ctx.schedule) ? null : 'Open an editable advising draft before adding the Bachelor Project.';
}
async function lockStudentAndTerm(ctx, session, update = {}) {
  const touched = await User.updateOne({ _id: ctx.student._id, role: ctx.student.role, isActive: true },
    { $inc: { __v: 1 }, ...update, $set: { bachelorProjectEligibility: ctx.value.eligibility.eligible, ...(update.$set || {}) } }, { session, timestamps: false, runValidators: true });
  if (touched.matchedCount !== 1) throw new ApiError(409, 'The student account changed. Refresh before continuing.');
  await AcademicTerm.updateOne({ _id: ctx.term._id, isCurrent: true }, { $inc: { __v: 1 } }, { session, timestamps: false });
}
async function audit(actor, student, schedule, action, session) {
  await ActivityLog.create([{ student: student._id, studentId: student.studentId || ref(student),
    action, scheduleVersion: schedule.version, staffMember: actor._id, staffFullName: actor.fullName,
    staffEmail: actor.email, staffRole: actor.role, metadata: { feature: 'Bachelor project / open draft', term: schedule.term } }], { session });
}
export async function saveBachelorProjectSeason(actor, studentId, body) {
  staff(actor);
  const input = bodyFields(body, ['season', 'expectedVersion']);
  enumeration(input.season, seasons, 'bachelor-project season');
  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 0) throw new ApiError(400, 'The current season version is required.');
  await User.db.transaction(async session => {
    const ctx = await context(actor, studentId, session, { editDraft: true }); editable(ctx);
    if (!ctx.value.permissions.canManageSchedule && !isEditableProjectDraft(ctx.schedule)) {
      throw new ApiError(409, 'Open an editable draft before setting its Bachelor Project season.');
    }
    if (!ctx.value.eligibility.eligible) throw new ApiError(409, ctx.value.eligibility.reason);
    if ((ctx.selection?.version ?? 0) !== input.expectedVersion) throw new ApiError(409, 'The selected season changed. Refresh before saving.');
    const project = ctx.schedule?.selectedCourses.find(isProject);
    if (project && project.bachelorSeason !== input.season) throw new ApiError(409, 'The project is already registered in this term. Its season cannot be changed independently of its schedule.');
    await lockStudentAndTerm(ctx, session);
    if (ctx.selection?.season === input.season) return;
    await BachelorProjectSelection.findOneAndUpdate({ _id: ctx.student._id },
      { $set: { season: input.season, selectedBy: actor._id }, $inc: { version: 1 } },
      { session, upsert: true, runValidators: true, setDefaultsOnInsert: false });
    editable(ctx);
  });
  return getBachelorProjectContext(actor, studentId);
}
export async function createOpenDraft(actor, studentId, body) {
  staff(actor); bodyFields(body, []);
  let created = false;
  try {
    await User.db.transaction(async session => {
      created = false;
      const ctx = await context(actor, studentId, session, { editDraft: true }); editable(ctx);
      if (ctx.schedule) {
        if (ctx.schedule.scheduleType !== 'Advising' || !['Draft', 'Reopened'].includes(ctx.schedule.status)) throw new ApiError(409, 'This term already has a review-ready or processed schedule. It must be reopened through the schedule workflow.');
        return; // Idempotent: opening an existing draft never replaces it.
      }
      const allowed = creditAllowance(ctx.student);
      await lockStudentAndTerm(ctx, session, { $set: { workflowStatus: 'Draft', blockingStep: 'Schedule incomplete', creditHourAllowance: allowed, updatedAt: new Date() } });
      const [schedule] = await Schedule.create([{ student: ctx.student._id, term: ctx.term._id,
        scheduleType: 'Advising', status: 'Draft', version: 1, selectedCourses: [], assignedSlots: [],
        allowedCreditHours: allowed, totalRegisteredHours: 0, extraCreditHours: 0, remainingCreditHours: allowed }], { session });
      await audit(actor, ctx.student, schedule, 'Schedule Created', session);
      editable(ctx); created = true;
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const current = await context(actor, studentId);
    if (current.schedule?.scheduleType !== 'Advising' || !['Draft', 'Reopened'].includes(current.schedule.status)) throw new ApiError(409, 'A schedule was created concurrently. Refresh before continuing.');
  }
  return { ...await getBachelorProjectContext(actor, studentId), created };
}
export function validateCompanionCourses(rows, courses) {
  const companions = rows.filter(row => !isProject(row));
  if (companions.length > 4) throw new ApiError(409, 'A bachelor project may accompany at most four courses.');
  let core = 0, humanities = 0;
  for (const row of companions) {
    const course = courses.find(c => ref(c) === ref(row.course) || norm(c.code) === norm(row.courseCode));
    if (!course) throw new ApiError(409, 'An accompanying course is missing from the catalogue.');
    const kind = companionKind(course);
    if (kind === 'humanities') humanities++;
    else if (kind === 'core') core++;
    else throw new ApiError(409, 'Only core courses and the permitted humanities may accompany the bachelor project.');
  }
  if (core > 2 || humanities > 2) throw new ApiError(409, 'At most two core courses and two humanities may accompany the bachelor project.');
  return companions;
}
function projectSeasonRegistrationReason(season, draftSeason) {
  if (!seasons.includes(season)) return 'Choose Winter or Spring for the Bachelor Project.';
  if (season !== draftSeason) return `The ${season} Bachelor Project season does not match the current ${draftSeason} draft. Choose ${draftSeason} to register it in this draft.`;
  return null;
}

export async function addBachelorProjectToDraft(actor, studentId, body) {
  staff(actor);
  const input = bodyFields(body, ['expectedVersion', 'season']);
  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 0) throw new ApiError(400, 'The current schedule version is required.');
  if (input.season !== undefined) enumeration(input.season, seasons, 'bachelor-project season');
  await User.db.transaction(async session => {
    const ctx = await context(actor, studentId, session, { editDraft: true }); editable(ctx);
    const blocked = projectScheduleBlock(ctx);
    if (blocked) throw new ApiError(409, blocked);
    const { schedule } = ctx;
    if (schedule.version !== input.expectedVersion) throw new ApiError(409, 'The schedule changed. Refresh before adding the project.');
    if (!ctx.value.eligibility.eligible) throw new ApiError(409, ctx.value.eligibility.reason);
    const season = input.season ?? ctx.selection?.season;
    if (!seasons.includes(ctx.term.season)) throw new ApiError(409, 'Bachelor Projects can only be added to Winter or Spring drafts.');
    const seasonReason = projectSeasonRegistrationReason(season, ctx.term.season);
    if (seasonReason) throw new ApiError(409, seasonReason);
    if (schedule.selectedCourses.some(isProject)) throw new ApiError(409, 'The bachelor project is already registered in this term.');
    const approvals = await validateProjectCompanionState(ctx, schedule.selectedCourses, session);
    if (approvals.length) await ExtraHoursRequest.updateMany({ _id: { $in: approvals.map(request => request._id) } }, { $inc: { __v: 1 } }, { session, timestamps: false });
    await lockStudentAndTerm(ctx, session);
    // Registration-only entry: no invented catalogue course, teaching credits, offering or weekly slots.
    // The existing registered-courses reader displays cached names and counts taught credits.
    schedule.selectedCourses.push({ courseCode: 'BACHELOR-PROJECT', courseName: 'Bachelor Project',
      creditHours: 0, isBachelorProject: true, bachelorSeason: season });
    schedule.version++;
    await schedule.save({ session });
    await audit(actor, ctx.student, schedule, 'Schedule Updated', session);
    editable(ctx);
  });
  return getBachelorProjectContext(actor, studentId);
}

export async function removeBachelorProjectFromDraft(actor, studentId, body) {
  staff(actor);
  const input = bodyFields(body, ['expectedVersion']);
  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 1) throw new ApiError(400, 'The current draft version is required.');
  await User.db.transaction(async session => {
    const ctx = await context(actor, studentId, session); editable(ctx);
    const schedule = ctx.schedule;
    if (!schedule || schedule.scheduleType !== 'Advising' || !['Draft', 'Reopened'].includes(schedule.status)) throw new ApiError(409, 'Create or open an editable advising draft first.');
    if (schedule.version !== input.expectedVersion) throw new ApiError(409, 'The draft changed. Refresh before removing the project.');
    if (!schedule.selectedCourses.some(isProject)) throw new ApiError(404, 'The bachelor project is not registered in this draft.');
    await lockStudentAndTerm(ctx, session);
    schedule.selectedCourses = schedule.selectedCourses.filter(row => !isProject(row));
    schedule.version++;
    await schedule.save({ session });
    await audit(actor, ctx.student, schedule, 'Schedule Updated', session);
    editable(ctx);
  });
  return getBachelorProjectContext(actor, studentId);
}

const hours = value => Math.round(value * 1e6) / 1e6;

function companionKind(course) {
  const code = norm(course.code);
  if (/^DE\d+$/.test(code) || ['MNGT601', 'HUMA1001', 'SEMINAR'].includes(code) || /\bseminar\b/i.test(course.name || '')) return 'humanities';
  return course.courseType === 'core' ? 'core' : 'unsupported';
}
async function activeExtraApprovals(ctx, session) {
  return ExtraHoursRequest.find({ student: ctx.student._id, term: ctx.term._id, coordinatorDecision: 'Approved',
    isHoursActivated: true, settlementStatus: { $in: ['Paid', 'Deferred to Next Installment'] } }).session(session).lean();
}
export async function validateProjectCompanionState(ctx, rows, session, existingApprovals = null) {
  const companions = validateCompanionCourses(rows, ctx.courses);
  if (!companions.length) return [];
  if (isProbation(ctx.student)) throw new ApiError(409, 'Probation students cannot activate extra-hour courses alongside the bachelor project.');
  const approvals = existingApprovals || await activeExtraApprovals(ctx, session);
  for (const row of companions) {
    const approved = approvals.some(request => request.requestedCourses.some(c =>
      ((ref(c.course) && ref(c.course) === ref(row.course)) || norm(c.courseCode) === norm(row.courseCode))
      && c.creditHours >= row.creditHours));
    if (!approved) throw new ApiError(409, 'Every accompanying course needs approved, paid or confirmed deferred extra hours before the project can be added.');
  }
  if (companions.reduce((sum, row) => sum + row.creditHours, 0) > 34) throw new ApiError(409, 'Accompanying courses cannot exceed 34 hours.');
  return approvals;
}
function requireCourseDraft(ctx) {
  if (!ctx.schedule || ctx.schedule.scheduleType !== 'Advising') throw new ApiError(409, 'Create an advising draft before selecting courses.');
}
function registeredHours(rows) {
  return hours(rows.reduce((sum, row) => {
    if (!Number.isFinite(row.creditHours) || row.creditHours < 0 || (!isProject(row) && row.creditHours <= 0)) throw new ApiError(409, 'A registered course has invalid credit hours. Correct it before selecting more courses.');
    return sum + row.creditHours;
  }, 0));
}
async function draftCourseRules(ctx, session) {
  requireCourseDraft(ctx);
  const { student, term, courses, schedule } = ctx;
  const byId = new Map(courses.map(c => [ref(c), c]));
  const byCode = new Map(courses.map(c => [norm(c.code), c]));
  const results = academicResults(student, courses);
  const passedIds = new Set(results.filter(r => r.outcome === 'Passed').map(r => ref(r.courseId)).filter(Boolean));
  const passedCodes = new Set(results.filter(r => r.outcome === 'Passed')
    .flatMap(r => [norm(r.courseCode), norm(byId.get(ref(r.courseId))?.code)]).filter(Boolean));
  const state = mandatoryCourseState(student, courses);
  const reasons = new Map();
  const unresolved = new Map();
  function mandatory(id, reason) {
    const course = byId.get(id);
    if (passedIds.has(id) || (course && passedCodes.has(norm(course.code)))) return;
    if (!reasons.has(id)) reasons.set(id, new Set());
    reasons.get(id).add(reason);
  }
  for (const id of state.failedCourses) mandatory(ref(id), 'Failed');
  for (const id of state.unattendedCourses) mandatory(ref(id), 'Unattended');
  // Resolve code-only histories with normalized codes; retain unknown records as explicit blockers.
  for (const row of results) {
    if (!['Failed', 'Unattended'].includes(row.outcome) || passedCodes.has(norm(row.courseCode)) || passedIds.has(ref(row.courseId))) continue;
    const course = byId.get(ref(row.courseId)) || byCode.get(norm(row.courseCode));
    if (course) mandatory(ref(course), row.outcome);
    else if (!row.courseId) {
      const code = norm(row.courseCode) || 'Unknown course';
      if (!unresolved.has(code)) unresolved.set(code, new Set());
      unresolved.get(code).add(row.outcome);
    }
  }
  const removals = await MandatoryRemovalRequest.find({ student: student._id, term: term._id }).session(session).lean();
  const removedIds = new Set(removals.filter(r => r.status === 'Approved').map(r => ref(r.course)));
  const offerings = await CourseOffering.find({ term: term._id, isPublished: true }).session(session).lean();
  const approvals = await activeExtraApprovals(ctx, session);
  const approvedByCourse = new Map();
  let requestedExtra = 0;
  if (!isProbation(student)) for (const request of approvals) {
    if (!Number.isFinite(request.totalRequestedHours) || request.totalRequestedHours <= 0) continue;
    requestedExtra += request.totalRequestedHours;
    for (const row of request.requestedCourses) {
      const course = byId.get(ref(row.course)) || byCode.get(norm(row.courseCode));
      if (!course || !Number.isFinite(row.creditHours) || row.creditHours <= 0) continue;
      approvedByCourse.set(ref(course), Math.max(approvedByCourse.get(ref(course)) || 0, Math.min(row.creditHours, course.creditHours)));
    }
  }
  const baseAllowance = creditAllowance(student);
  const approvedExtraHours = hours(Math.max(0, Math.min(34 - baseAllowance, requestedExtra, [...approvedByCourse.values()].reduce((a, b) => a + b, 0))));
  const policy = await currentHourPolicy({ student, term, selectedCourses: schedule.selectedCourses, catalogue: courses, session });
  const allowedHours = hours(Math.min(policy.maxAllowed, baseAllowance + approvedExtraHours));
  const consumedHours = registeredHours(schedule.selectedCourses);
  const selectedIds = new Set(schedule.selectedCourses.filter(row => !isProject(row)).map(row => ref(row.course) || ref(byCode.get(norm(row.courseCode)))));
  const offeringsByCourse = new Map();
  for (const offering of offerings) {
    if (!offeringsByCourse.has(ref(offering.course))) offeringsByCourse.set(ref(offering.course), []);
    offeringsByCourse.get(ref(offering.course)).push(offering);
  }
  function curriculumSemesters(course) {
    return defaultOfferingGroups(course)
      .filter(g => ['Both', 'None', student.major].includes(normalizeOfferingMajor(g.major)))
      .map(g => Number(g.semester)).filter(value => Number.isInteger(value) && value >= 1 && value <= 10);
  }
  function matchesTermSeason(course) {
    if (!['Winter', 'Spring'].includes(term.season)) return true;
    const semesters = curriculumSemesters(course);
    if (!semesters.length) return null;
    return semesters.some(semester => semester % 2 === (term.season === 'Winter' ? 1 : 0));
  }
  function eligibility(course, required) {
    if (course.isDeleted) return 'This course has been removed from the catalogue.';
    if (!Number.isFinite(course.creditHours) || course.creditHours <= 0) return 'Credit hours are missing or invalid.';
    if (!Number.isInteger(student.currentSemester) || student.currentSemester < 1 || student.currentSemester > 10) return 'The student current semester must be recorded before selecting courses.';
    if (course.faculty && student.faculty && course.faculty.toUpperCase() !== student.faculty.toUpperCase()) return 'This course belongs to another faculty.';
    const major = normalizeOfferingMajor(course.facultyMajor ?? course.major);
    if (!['Both', 'None', student.major].includes(major)) return 'This course is not eligible for the student major.';
    const placements = defaultOfferingGroups(course).filter(g => ['Both', 'None', student.major].includes(normalizeOfferingMajor(g.major)));
    if (required && ['Winter', 'Spring'].includes(term.season)) {
      const matches = matchesTermSeason(course);
      if (matches === null) return 'The course curriculum semester must be recorded before selecting it.';
      if (!matches) return `${term.season} allows only ${term.season === 'Winter' ? 'odd' : 'even'}-semester failed and unattended courses.`;
    }
    if (!required && !placements.some(g => Number(g.semester) <= student.currentSemester)) return 'This course is ahead of the student semester progression.';
    const available = (offeringsByCourse.get(ref(course)) || []).filter(o => {
      if (o.season !== term.season || o.academicYear !== term.academicYear) return false;
      const groups = o.eligibleMajorGroups?.length ? o.eligibleMajorGroups : defaultOfferingGroups(course);
      const possible = groups.filter(g => Number(g.semester) <= student.currentSemester);
      if (student.major) return possible.some(g => ['Both', student.major].includes(normalizeOfferingMajor(g.major)));
      return possible.some(g => normalizeOfferingMajor(g.major) === 'Both') || ['CS', 'DMET'].every(m => possible.some(g => normalizeOfferingMajor(g.major) === m));
    });
    if (!available.length) return 'No published offering is available for this student in the current term.';
    const missingIds = (course.prerequisites || []).filter(p => !passedIds.has(ref(p)) && !passedCodes.has(norm(byId.get(ref(p))?.code)));
    const missingCodes = (course.prerequisiteCodes || []).filter(code => !passedCodes.has(norm(code)));
    if (missingIds.length || missingCodes.length) {
      const names = [...new Set([...missingCodes, ...missingIds.map(p => byId.get(ref(p))?.code || 'a missing prerequisite')])];
      return 'Unmet prerequisites: ' + names.join(', ') + '.';
    }
    return null;
  }
  function item(course, why = []) {
    const required = reasons.has(ref(course)) && !removedIds.has(ref(course));
    const issue = eligibility(course, required);
    const semesters = curriculumSemesters(course);
    return { id: ref(course), code: course.code, name: course.name, creditHours: course.creditHours,
      curriculumSemester: semesters.length ? Math.min(...semesters) : null,
      reasons: why, selected: selectedIds.has(ref(course)), eligible: !issue, unavailableReason: issue, matchesTermSeason: matchesTermSeason(course),
      approvedExtraHours: approvedByCourse.get(ref(course)) || 0, bachelorKind: companionKind(course) };
  }
  const mandatoryItems = [];
  for (const [id, why] of reasons) {
    if (removedIds.has(id)) continue;
    const course = byId.get(id);
    mandatoryItems.push(course ? item(course, [...why]) : { id, code: 'Unavailable', name: 'Course missing from catalogue', creditHours: null,
      reasons: [...why], selected: selectedIds.has(id), eligible: false, unavailableReason: 'Restore this course record or resolve its mandatory designation before selecting other courses.' });
  }
  for (const [code, why] of unresolved) mandatoryItems.push({ id: 'missing:' + code, code, name: 'Course missing from catalogue', creditHours: null,
    reasons: [...why], selected: false, eligible: false, unavailableReason: 'This academic result has no matching course record.' });
  const mandatoryComplete = mandatoryItems.every(row => row.selected);
  const otherItems = courses.filter(course => !reasons.has(ref(course)) && !removedIds.has(ref(course))
    && !passedIds.has(ref(course)) && !passedCodes.has(norm(course.code)))
    .map(course => item(course)).filter(row => row.eligible);
  const sort = (a, b) => ((a.curriculumSemester ?? Infinity) - (b.curriculumSemester ?? Infinity))
    || a.code.localeCompare(b.code, undefined, { numeric: true });
  mandatoryItems.sort(sort); otherItems.sort(sort);
  const registeredApprovedCoverage = hours(schedule.selectedCourses.filter(row => !isProject(row)).reduce((sum, row) => {
    const id = ref(row.course) || ref(byCode.get(norm(row.courseCode)));
    return sum + Math.min(row.creditHours, approvedByCourse.get(id) || 0);
  }, 0));
  const bachelorCounts = { core: 0, humanities: 0, unsupported: 0 };
  for (const row of schedule.selectedCourses.filter(row => !isProject(row))) {
    const course = byId.get(ref(row.course)) || byCode.get(norm(row.courseCode));
    bachelorCounts[course ? companionKind(course) : 'unsupported']++;
  }
  return { mandatoryItems, otherItems, mandatoryComplete, canSelectOther: mandatoryComplete && consumedHours < allowedHours,
    removedMandatoryCount: [...reasons.keys()].filter(id => removedIds.has(id)).length,
    budget: { baseAllowance, approvedExtraHours, allowedHours, consumedHours, remainingHours: hours(Math.max(0, allowedHours - consumedHours)) },
    registeredApprovedCoverage, bachelorCounts, hasBachelorProject: schedule.selectedCourses.some(isProject),
    offerings, approvals, removals, byId, byCode, reasons, removedIds, approvedByCourse };
}
async function courseSelectionContext(ctx) {
  const rules = await draftCourseRules(ctx, null);
  const { mandatoryItems, otherItems, mandatoryComplete, canSelectOther, removedMandatoryCount, budget,
    registeredApprovedCoverage, bachelorCounts, hasBachelorProject } = rules;
  const requests = await removalRequestRows({ student: ctx.student._id, term: ctx.term._id });
  return { ...ctx.value, projectRegistration: await projectRegistrationAvailability(ctx), schedule: ctx.value.schedule ? { ...ctx.value.schedule, allowedCreditHours: budget.baseAllowance,
    totalRegisteredHours: budget.consumedHours, remainingCreditHours: budget.remainingHours,
    extraCreditHours: hours(Math.max(0, budget.consumedHours - budget.baseAllowance)) } : null,
    courseSelection: { mandatoryItems, otherItems, mandatoryComplete, canSelectOther,
      removedMandatoryCount, budget, registeredApprovedCoverage, bachelorCounts, hasBachelorProject, removalRequests: requests } };
}
export async function getDraftCourseSelection(actor, studentId) {
  return courseSelectionContext(await context(actor, studentId));
}
export async function addDraftCourses(actor, studentId, body) {
  staff(actor);
  const input = bodyFields(body, ['phase', 'courseIds', 'expectedVersion']);
  enumeration(input.phase, ['mandatory', 'other'], 'course-selection phase');
  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 1) throw new ApiError(400, 'The current draft version is required.');
  if (!Array.isArray(input.courseIds) || !input.courseIds.length || input.courseIds.length > 100) throw new ApiError(400, 'Select between one and 100 courses.');
  const ids = input.courseIds.map(id => ref(objectId(id)));
  if (new Set(ids).size !== ids.length) throw new ApiError(400, 'Duplicate courses are not allowed.');
  await User.db.transaction(async session => {
    const ctx = await context(actor, studentId, session, { editDraft: true }); editable(ctx); requireCourseDraft(ctx);
    if (!['Draft', 'Reopened'].includes(ctx.schedule.status)) throw new ApiError(409, 'Only an open draft or reopened schedule can be edited.');
    if (ctx.schedule.version !== input.expectedVersion) throw new ApiError(409, 'The draft changed. Refresh before selecting courses.');
    const rules = await draftCourseRules(ctx, session);
    if (input.phase === 'other' && !rules.mandatoryComplete) throw new ApiError(409, 'Register the remaining failed and unattended mandatory courses first, unless an approved removal applies.');
    const choices = input.phase === 'mandatory' ? rules.mandatoryItems : rules.otherItems;
    const chosen = ids.map(id => {
      const row = choices.find(c => c.id === id);
      if (!row) throw new ApiError(409, 'A selected course is not eligible for this phase. Refresh the course list.');
      if (row.selected) throw new ApiError(409, row.code + ' is already registered.');
      if (!row.eligible) throw new ApiError(409, row.code + ': ' + row.unavailableReason);
      return rules.byId.get(id);
    });
    const added = chosen.map(c => ({ course: c._id, courseCode: c.code, courseName: c.name, creditHours: c.creditHours, isMandatory: input.phase === 'mandatory' }));
    const combined = [...ctx.schedule.selectedCourses.map(row => row.toObject()), ...added];
    const total = registeredHours(combined);
    if (total > rules.budget.allowedHours + 1e-8) throw new ApiError(409, 'These courses exceed the available credit hours. Approved, activated extra hours are required before exceeding the allowance.');
    const coverage = combined.filter(row => !isProject(row)).reduce((sum, row) => sum + Math.min(row.creditHours, rules.approvedByCourse.get(ref(row.course) || ref(rules.byCode.get(norm(row.courseCode)))) || 0), 0);
    if (total - rules.budget.baseAllowance > coverage + 1e-8) throw new ApiError(409, 'The extra hours must be approved and activated for the selected courses.');
    if (combined.some(isProject)) {
      if (!ctx.value.eligibility.eligible) throw new ApiError(409, 'Bachelor-project eligibility changed. Review the project registration before adding accompanying courses.');
      await validateProjectCompanionState(ctx, combined, session, rules.approvals);
    }
    await lockStudentAndTerm(ctx, session, { $set: { creditHourAllowance: rules.budget.baseAllowance } });
    await Course.updateMany({ _id: { $in: chosen.map(c => c._id) } }, { $inc: { __v: 1 } }, { session, timestamps: false });
    const offeringIds = rules.offerings.filter(o => ids.includes(ref(o.course))).map(o => o._id);
    await CourseOffering.updateMany({ _id: { $in: offeringIds } }, { $inc: { __v: 1 } }, { session, timestamps: false });
    if (rules.removals.length) await MandatoryRemovalRequest.updateMany({ _id: { $in: rules.removals.map(r => r._id) } }, { $inc: { __v: 1 } }, { session, timestamps: false });
    if (rules.approvals.length) await ExtraHoursRequest.updateMany({ _id: { $in: rules.approvals.map(r => r._id) } }, { $inc: { __v: 1 } }, { session, timestamps: false });
    ctx.schedule.selectedCourses.push(...added);
    for (const row of ctx.schedule.selectedCourses) if (!isProject(row)) row.isMandatory = rules.reasons.has(ref(row.course)) && !rules.removedIds.has(ref(row.course));
    ctx.schedule.totalRegisteredHours = total;
    ctx.schedule.allowedCreditHours = rules.budget.baseAllowance;
    ctx.schedule.extraCreditHours = hours(Math.max(0, total - rules.budget.baseAllowance));
    ctx.schedule.remainingCreditHours = hours(Math.max(0, rules.budget.allowedHours - total));
    await refreshCourseValidation(ctx, rules, session);
    ctx.schedule.version++;
    await ctx.schedule.save({ session });
    await audit(actor, ctx.student, ctx.schedule, 'Schedule Updated', session);
    editable(ctx);
  });
  return getDraftCourseSelection(actor, studentId);
}

export async function removeDraftCourse(actor, studentId, courseIdParam, body) {
  staff(actor);
  const input = bodyFields(body, ['expectedVersion']);
  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 1) {
    throw new ApiError(400, 'The current draft version is required.');
  }
  const targetId = ref(objectId(courseIdParam));
  await User.db.transaction(async session => {
    const ctx = await context(actor, studentId, session, { editDraft: true });
    editable(ctx);
    requireCourseDraft(ctx);
    if (!['Draft', 'Reopened'].includes(ctx.schedule.status)) {
      throw new ApiError(409, 'Only an open draft or reopened schedule can be edited.');
    }
    if (ctx.schedule.version !== input.expectedVersion) {
      throw new ApiError(409, 'The draft changed. Refresh before modifying courses.');
    }
    const rules = await draftCourseRules(ctx, session);
    const targetCourse = ctx.courses.find(c => ref(c) === targetId);
    const courseIndex = ctx.schedule.selectedCourses.findIndex(row => {
      if (isProject(row)) return false;
      return ref(row.course) === targetId || ref(row._id) === targetId || (targetCourse && norm(row.courseCode) === norm(targetCourse.code));
    });
    if (courseIndex === -1) {
      throw new ApiError(404, 'This course is not registered in the draft schedule.');
    }
    const selectedRow = ctx.schedule.selectedCourses[courseIndex];
    // Deselecting changes this draft only; academic results and approved removals
    // remain authoritative for whether the course is still mandatory.
    await lockStudentAndTerm(ctx, session);

    const courseRefId = ref(selectedRow.course) || (targetCourse ? ref(targetCourse) : targetId);
    const courseCodeNorm = norm(selectedRow.courseCode || targetCourse?.code);
    const matchesSlot = slot => ref(slot.course) === courseRefId || norm(slot.courseCode) === courseCodeNorm;
    const removedSlots = ctx.schedule.assignedSlots.filter(matchesSlot);
    const seen = new Set();
    for (const slot of removedSlots) {
      if (!ownsSeat(ctx.schedule, slot)) continue;
      const key = ref(slot.courseOffering) + ':' + ref(slot.slotId);
      if (seen.has(key)) continue;
      seen.add(key);
      const offering = await CourseOffering.findOne({ _id: slot.courseOffering, term: ctx.term._id }).session(session);
      const stored = offering?.slots.id(slot.slotId);
      if (!stored || !Number.isInteger(stored.assignedStudentCount) || stored.assignedStudentCount < 1 || stored.remainingCapacity >= stored.maxCapacity) {
        throw new ApiError(409, 'The slot reservation changed. Refresh before deselecting the course.');
      }
      {
        const released = await CourseOffering.updateOne(
          {
            _id: offering._id,
            __v: offering.__v,
            slots: { $elemMatch: { _id: stored._id, assignedStudentCount: stored.assignedStudentCount, remainingCapacity: stored.remainingCapacity } }
          },
          { $inc: { 'slots.$.assignedStudentCount': -1, 'slots.$.remainingCapacity': 1, __v: 1 } },
          { session }
        );
        if (released.modifiedCount !== 1) {
          throw new ApiError(409, 'The slot changed. Refresh before removing the course.');
        }
      }
    }

    ctx.schedule.selectedCourses.splice(courseIndex, 1);
    ctx.schedule.assignedSlots = ctx.schedule.assignedSlots.filter(slot => !matchesSlot(slot));

    const total = registeredHours(ctx.schedule.selectedCourses);
    ctx.schedule.totalRegisteredHours = total;
    ctx.schedule.allowedCreditHours = rules.budget.baseAllowance;
    ctx.schedule.extraCreditHours = hours(Math.max(0, total - rules.budget.baseAllowance));
    ctx.schedule.remainingCreditHours = hours(Math.max(0, rules.budget.allowedHours - total));
    await refreshCourseValidation(ctx, rules, session);
    if (ctx.schedule.status === 'Ready for Student Review') {
      ctx.schedule.status = 'Draft';
    }
    ctx.schedule.version++;
    await ctx.schedule.save({ session });
    await audit(actor, ctx.student, ctx.schedule, 'Schedule Updated', session);
    editable(ctx);
  });
  return getDraftCourseSelection(actor, studentId);
}

async function refreshCourseValidation(ctx, rules, session) {
  const offerings = await CourseOffering.find({ term: ctx.term._id }).session(session).lean();
  const checked = inspectDraft({ student: ctx.student, term: ctx.term, schedule: ctx.schedule,
    courses: ctx.courses, offerings, removals: rules.removals, approvals: rules.approvals,
    hourPolicy: { maxAllowed: rules.budget.allowedHours } });
  ctx.schedule.validationIssues = checked.issues.map(issue => issue.message);
}

export function slotsOverlap(a, b) {
  return a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
}

export async function getDraftCourseSlots(actor, studentId, courseIdParam) {
  staff(actor);
  const targetId = ref(objectId(courseIdParam));
  const ctx = await context(actor, studentId);
  requireCourseDraft(ctx);
  const course = ctx.courses.find(c => ref(c) === targetId || norm(c.code) === norm(courseIdParam));
  if (!course) throw new ApiError(404, 'Course not found in catalogue.');
  if (isProject(course)) throw new ApiError(400, 'The bachelor project does not have weekly timetable slots.');

  const selectedRow = ctx.schedule?.selectedCourses.find(row => !isProject(row) && (ref(row.course) === ref(course) || norm(row.courseCode) === norm(course.code)));
  if (!selectedRow) throw new ApiError(404, 'This course is not registered in the draft schedule.');

  const offering = await CourseOffering.findOne({ course: course._id, term: ctx.term._id, isPublished: true }).lean();
  if (!offering) {
    return {
      course: {
        id: ref(course),
        code: course.code,
        name: course.name,
        lectureHours: course.lectureHours || 0,
        tutorialHours: course.tutorialHours || 0,
        labHours: course.labHours || 0,
        requiredSlots: requiredCourseSlots(course),
      },
      offeringId: null,
      isPublished: false,
      slots: [],
      assignedSlots: []
    };
  }

  const assignedSlotIds = new Set((ctx.schedule?.assignedSlots || []).map(s => ref(s.slotId)));
  const assignedForCourse = (ctx.schedule?.assignedSlots || []).filter(s => ref(s.course) === ref(course));

  const slots = offering.slots.filter(slot => allowsStudent(slot, offering, ctx.student)).map(slot => {
    const isAssigned = assignedSlotIds.has(ref(slot._id));
    const clash = !isAssigned && (ctx.schedule?.assignedSlots || []).find(existing =>
      ref(existing.slotId) !== ref(slot._id) && slotsOverlap(existing, slot)
    );
    return {
      id: ref(slot._id),
      slotId: ref(slot._id),
      courseOfferingId: ref(offering._id),
      componentType: slot.componentType,
      major: slot.major,
      groupNumber: slot.groupNumber,
      tutorialNumber: slot.tutorialNumber,
      day: slot.day,
      startTime: slot.startTime,
      endTime: slot.endTime,
      room: slot.room,
      instructor: slot.instructor || '',
      maxCapacity: slot.maxCapacity,
      assignedStudentCount: slot.assignedStudentCount,
      remainingCapacity: slot.remainingCapacity,
      isAssigned,
      isFull: slot.remainingCapacity <= 0,
      clash: clash ? {
        courseCode: clash.courseCode || ctx.courses.find(c => ref(c) === ref(clash.course))?.code || 'Another course',
        componentType: clash.componentType,
        day: clash.day,
        startTime: clash.startTime,
        endTime: clash.endTime
      } : null
    };
  });

  return {
    course: {
      id: ref(course),
      code: course.code,
      name: course.name,
      lectureHours: course.lectureHours || 0,
      tutorialHours: course.tutorialHours || 0,
      labHours: course.labHours || 0,
      requiredSlots: requiredCourseSlots(course),
    },
    offeringId: ref(offering._id),
    isPublished: true,
    slots,
    assignedSlots: assignedForCourse.map(s => ({
      _id: ref(s._id),
      slotId: ref(s.slotId),
      componentType: s.componentType,
      groupNumber: s.groupNumber,
      tutorialNumber: s.tutorialNumber,
      day: s.day,
      startTime: s.startTime,
      endTime: s.endTime,
      room: s.room
    }))
  };
}

export async function assignDraftSlots(actor, studentId, body) {
  staff(actor);
  const input = bodyFields(body, ['courseId', 'slotId', 'slotIds', 'expectedVersion']);
  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 1) {
    throw new ApiError(400, 'The current draft version is required.');
  }
  const courseId = ref(objectId(input.courseId));
  const slotIdsToAssign = input.slotIds ? input.slotIds.map(id => ref(objectId(id))) : [ref(objectId(input.slotId))];
  if (!slotIdsToAssign.length) {
    throw new ApiError(400, 'At least one slot must be selected.');
  }
  if (new Set(slotIdsToAssign).size !== slotIdsToAssign.length) throw new ApiError(400, 'The same slot cannot be assigned twice.');

  await User.db.transaction(async session => {
    const ctx = await context(actor, studentId, session, { editDraft: true });
    editable(ctx);
    requireCourseDraft(ctx);
    if (!['Draft', 'Reopened'].includes(ctx.schedule.status)) {
      throw new ApiError(409, 'Only an open draft or reopened schedule can be edited.');
    }
    if (ctx.schedule.version !== input.expectedVersion) {
      throw new ApiError(409, 'The draft changed. Refresh before assigning slots.');
    }

    const course = ctx.courses.find(c => ref(c) === courseId);
    if (!course) throw new ApiError(404, 'Course not found.');
    if (isProject(course)) throw new ApiError(400, 'The bachelor project does not have weekly timetable slots.');

    const registered = ctx.schedule.selectedCourses.some(row => !isProject(row) && (ref(row.course) === courseId || norm(row.courseCode) === norm(course.code)));
    if (!registered) throw new ApiError(409, 'The course must be registered in the draft schedule before assigning slots.');

    const offering = await CourseOffering.findOne({ course: course._id, term: ctx.term._id, isPublished: true }).session(session);
    if (!offering) throw new ApiError(409, 'No published offering is available for this course in the current term.');

    const newlyAssigned = [];
    for (const slotId of slotIdsToAssign) {
      const offeringSlot = offering.slots.id(slotId);
      if (!offeringSlot) throw new ApiError(404, 'Slot not found in course offering.');
      if (!allowsStudent(offeringSlot, offering, ctx.student)) throw new ApiError(409, 'This slot is not open to the student major.');

      if (ctx.schedule.assignedSlots.some(s => ref(s.slotId) === ref(offeringSlot._id))) {
        throw new ApiError(409, `${offeringSlot.componentType} slot on ${offeringSlot.day} ${offeringSlot.startTime} is already assigned.`);
      }

      const required = requiredSlotCount(course, offeringSlot.componentType);
      const count = ctx.schedule.assignedSlots.filter(s => ref(s.course) === courseId && s.componentType === offeringSlot.componentType).length;
      if (count >= required) throw new ApiError(409, `${course.code} requires ${required} ${offeringSlot.componentType} slot(s). Unassign an existing meeting or use change slot to replace it.`);

      for (const existing of ctx.schedule.assignedSlots) {
        if (slotsOverlap(existing, offeringSlot)) {
          const clashName = existing.courseCode || ctx.courses.find(c => ref(c) === ref(existing.course))?.code || 'Another course';
          throw new ApiError(409, `Timetable clash: ${course.code} ${offeringSlot.componentType} (${offeringSlot.day} ${offeringSlot.startTime}–${offeringSlot.endTime}) overlaps with assigned ${clashName} ${existing.componentType} (${existing.day} ${existing.startTime}–${existing.endTime}).`);
        }
      }

      for (const earlier of newlyAssigned) {
        if (slotsOverlap(earlier, offeringSlot)) {
          throw new ApiError(409, `Timetable clash: ${offeringSlot.componentType} (${offeringSlot.day} ${offeringSlot.startTime}–${offeringSlot.endTime}) overlaps with ${earlier.componentType} (${earlier.day} ${earlier.startTime}–${earlier.endTime}).`);
        }
      }

      const claimed = await CourseOffering.updateOne(
        {
          _id: offering._id,
          slots: {
            $elemMatch: {
              _id: offeringSlot._id,
              remainingCapacity: { $gt: 0 }
            }
          }
        },
        {
          $inc: {
            'slots.$.assignedStudentCount': 1,
            'slots.$.remainingCapacity': -1,
            __v: 1
          }
        },
        { session }
      );
      if (claimed.modifiedCount !== 1) {
        throw new ApiError(409, `The ${offeringSlot.componentType} slot in group ${offeringSlot.groupNumber} is full or has changed. Please refresh and select another slot.`);
      }

      const slotToAdd = {
        course: course._id,
        courseOffering: offering._id,
        slotId: offeringSlot._id,
        capacityReserved: true,
        componentType: offeringSlot.componentType,
        major: offeringSlot.major || 'Both',
        groupNumber: offeringSlot.groupNumber,
        tutorialNumber: offeringSlot.tutorialNumber,
        day: offeringSlot.day,
        startTime: offeringSlot.startTime,
        endTime: offeringSlot.endTime,
        room: offeringSlot.room
      };
      newlyAssigned.push(slotToAdd);
      ctx.schedule.assignedSlots.push(slotToAdd);
    }
    await refreshCourseValidation(ctx, await draftCourseRules(ctx, session), session);

    if (ctx.schedule.status === 'Ready for Student Review') {
      ctx.schedule.status = 'Draft';
    }
    ctx.schedule.version++;
    await ctx.schedule.save({ session });
    await audit(actor, ctx.student, ctx.schedule, 'Schedule Updated', session);
    editable(ctx);
  });

  return getBachelorProjectContext(actor, studentId);
}

export async function changeDraftSlot(actor, studentId, slotIdParam, body) {
  staff(actor);
  const input = bodyFields(body, ['newSlotId', 'expectedVersion']);
  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 1) {
    throw new ApiError(400, 'The current draft version is required.');
  }
  const targetAssignedId = ref(objectId(slotIdParam));
  const newSlotId = ref(objectId(input.newSlotId));

  await User.db.transaction(async session => {
    const ctx = await context(actor, studentId, session, { editDraft: true });
    editable(ctx);
    requireCourseDraft(ctx);
    if (!['Draft', 'Reopened'].includes(ctx.schedule.status)) {
      throw new ApiError(409, 'Only an open draft or reopened schedule can be edited.');
    }
    if (ctx.schedule.version !== input.expectedVersion) {
      throw new ApiError(409, 'The draft changed. Refresh before modifying slots.');
    }

    const slotIndex = ctx.schedule.assignedSlots.findIndex(s => ref(s._id) === targetAssignedId || ref(s.slotId) === targetAssignedId);
    if (slotIndex === -1) {
      throw new ApiError(404, 'Assigned slot not found in draft schedule.');
    }
    const oldSlot = ctx.schedule.assignedSlots[slotIndex];

    if (ref(oldSlot.slotId) === newSlotId) {
      throw new ApiError(400, 'The student is already assigned to this exact slot.');
    }

    const offering = await CourseOffering.findOne({
      _id: oldSlot.courseOffering,
      term: ctx.term._id,
      isPublished: true
    }).session(session);
    if (!offering) throw new ApiError(404, 'Course offering not found or is unpublished.');

    const newOfferingSlot = offering.slots.id(newSlotId);
    if (!newOfferingSlot) throw new ApiError(404, 'The replacement slot was not found in this course offering.');
    if (!allowsStudent(newOfferingSlot, offering, ctx.student)) throw new ApiError(409, 'This slot is not open to the student major.');

    if (newOfferingSlot.componentType !== oldSlot.componentType) {
      throw new ApiError(400, `Cannot replace a ${oldSlot.componentType} slot with a ${newOfferingSlot.componentType} slot.`);
    }

    for (let i = 0; i < ctx.schedule.assignedSlots.length; i++) {
      if (i === slotIndex) continue;
      const other = ctx.schedule.assignedSlots[i];
      if (slotsOverlap(other, newOfferingSlot)) {
        const clashName = other.courseCode || ctx.courses.find(c => ref(c) === ref(other.course))?.code || 'Another course';
        throw new ApiError(409, `Timetable clash: New ${newOfferingSlot.componentType} (${newOfferingSlot.day} ${newOfferingSlot.startTime}–${newOfferingSlot.endTime}) overlaps with assigned ${clashName} ${other.componentType} (${other.day} ${other.startTime}–${other.endTime}).`);
      }
    }

    const released = ownsSeat(ctx.schedule, oldSlot) ? await CourseOffering.updateOne(
      {
        _id: offering._id,
        slots: {
          $elemMatch: {
            _id: oldSlot.slotId,
            assignedStudentCount: { $gt: 0 }
          }
        }
      },
      {
        $inc: {
          'slots.$.assignedStudentCount': -1,
          'slots.$.remainingCapacity': 1,
          __v: 1
        }
      },
      { session }
    ) : { modifiedCount: 1 };
    if (released.modifiedCount !== 1) {
      throw new ApiError(409, 'The original slot state has changed. Please refresh and retry.');
    }

    const claimed = await CourseOffering.updateOne(
      {
        _id: offering._id,
        slots: {
          $elemMatch: {
            _id: newOfferingSlot._id,
            remainingCapacity: { $gt: 0 }
          }
        }
      },
      {
        $inc: {
          'slots.$.assignedStudentCount': 1,
          'slots.$.remainingCapacity': -1,
          __v: 1
        }
      },
      { session }
    );
    if (claimed.modifiedCount !== 1) {
      throw new ApiError(409, `The new slot in group ${newOfferingSlot.groupNumber} is full or has changed. Please refresh and select another slot.`);
    }

    ctx.schedule.assignedSlots[slotIndex] = {
      course: oldSlot.course,
      courseOffering: offering._id,
      slotId: newOfferingSlot._id,
      capacityReserved: true,
      componentType: newOfferingSlot.componentType,
      major: newOfferingSlot.major || 'Both',
      groupNumber: newOfferingSlot.groupNumber,
      tutorialNumber: newOfferingSlot.tutorialNumber,
      day: newOfferingSlot.day,
      startTime: newOfferingSlot.startTime,
      endTime: newOfferingSlot.endTime,
      room: newOfferingSlot.room
    };
    await refreshCourseValidation(ctx, await draftCourseRules(ctx, session), session);

    if (ctx.schedule.status === 'Ready for Student Review') {
      ctx.schedule.status = 'Draft';
    }
    ctx.schedule.version++;
    await ctx.schedule.save({ session });
    await audit(actor, ctx.student, ctx.schedule, 'Schedule Updated', session);
    editable(ctx);
  });

  return getBachelorProjectContext(actor, studentId);
}

export async function removeDraftSlot(actor, studentId, slotIdParam, body) {
  staff(actor);
  const input = bodyFields(body, ['expectedVersion']);
  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 1) {
    throw new ApiError(400, 'The current draft version is required.');
  }
  const targetAssignedId = ref(objectId(slotIdParam));

  await User.db.transaction(async session => {
    const ctx = await context(actor, studentId, session, { editDraft: true });
    editable(ctx);
    requireCourseDraft(ctx);
    if (!['Draft', 'Reopened'].includes(ctx.schedule.status)) {
      throw new ApiError(409, 'Only an open draft or reopened schedule can be edited.');
    }
    if (ctx.schedule.version !== input.expectedVersion) {
      throw new ApiError(409, 'The draft changed. Refresh before modifying slots.');
    }

    const slotIndex = ctx.schedule.assignedSlots.findIndex(s => ref(s._id) === targetAssignedId || ref(s.slotId) === targetAssignedId);
    if (slotIndex === -1) {
      throw new ApiError(404, 'Assigned slot not found in draft schedule.');
    }
    const targetSlot = ctx.schedule.assignedSlots[slotIndex];

    const released = ownsSeat(ctx.schedule, targetSlot) ? await CourseOffering.updateOne(
      {
        _id: targetSlot.courseOffering,
        slots: {
          $elemMatch: {
            _id: targetSlot.slotId,
            assignedStudentCount: { $gt: 0 }
          }
        }
      },
      {
        $inc: {
          'slots.$.assignedStudentCount': -1,
          'slots.$.remainingCapacity': 1,
          __v: 1
        }
      },
      { session }
    ) : { modifiedCount: 1 };
    if (released.modifiedCount !== 1) {
      throw new ApiError(409, 'The slot state has changed. Please refresh and retry.');
    }

    ctx.schedule.assignedSlots.splice(slotIndex, 1);
    await refreshCourseValidation(ctx, await draftCourseRules(ctx, session), session);

    if (ctx.schedule.status === 'Ready for Student Review') {
      ctx.schedule.status = 'Draft';
    }
    ctx.schedule.version++;
    await ctx.schedule.save({ session });
    await audit(actor, ctx.student, ctx.schedule, 'Schedule Updated', session);
    editable(ctx);
  });

  return getBachelorProjectContext(actor, studentId);
}


const removalCategories = ['Makeup Eligibility', 'Deferral (>157 hours)', 'Restricted Course Pair'];
function requestText(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 2000) throw new ApiError(400, label + ' is required and must be at most 2000 characters.');
  return value.trim();
}
async function removalRequestRows(filter) {
  const rows = await MandatoryRemovalRequest.find(filter).sort({ createdAt: -1, _id: -1 })
    .populate('student', 'fullName studentId').populate('advisor', 'fullName email')
    .populate('course', 'code name creditHours').populate('term', 'name').populate('reviewedBy', 'fullName').lean();
  return rows.map(r => ({ id: ref(r), version: r.__v || 0, studentId: ref(r.student), studentName: r.student?.fullName || 'Student unavailable',
    universityId: r.student?.studentId || '', advisorId: ref(r.advisor), advisorName: r.advisor?.fullName || 'Advisor unavailable', advisorEmail: r.advisor?.email || '',
    courseId: ref(r.course), courseCode: r.course?.code || 'Course unavailable', courseName: r.course?.name || '', creditHours: r.course?.creditHours,
    termName: r.term?.name || 'Term unavailable', reasonCategory: r.reasonCategory, reasonDetails: r.reasonDetails,
    status: r.status, responseNote: r.coordinatorResponseNote, reviewer: r.reviewedBy?.fullName || '', createdAt: r.createdAt, reviewedAt: r.reviewedAt }));
}
export async function listMandatoryRemovalRequests(actor) {
  staff(actor); requireActor(actor, ['Coordinator']);
  const [requests, roster] = await Promise.all([removalRequestRows({}), User.find({ role: 'Advisor' }).select('fullName').sort({ fullName: 1, _id: 1 }).lean()]);
  const advisors = new Map(roster.map(a => [ref(a), { id: ref(a), fullName: a.fullName }]));
  for (const request of requests) if (request.advisorId && !advisors.has(request.advisorId)) advisors.set(request.advisorId, { id: request.advisorId, fullName: request.advisorName });
  return { requests, advisors: [...advisors.values()].sort((a, b) => a.fullName.localeCompare(b.fullName)) };
}
export async function requestMandatoryRemoval(actor, studentId, body) {
  staff(actor); requireActor(actor, ['Advisor']);
  const input = bodyFields(body, ['courseId', 'reasonCategory', 'reasonDetails', 'makeupAttempt', 'expectedVersion']);
  const courseId = ref(objectId(input.courseId));
  enumeration(input.reasonCategory, removalCategories, 'removal reason');
  const details = requestText(input.reasonDetails, 'Removal reason');
  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 1) throw new ApiError(400, 'The current draft version is required.');
  await User.db.transaction(async session => {
    const ctx = await context(actor, studentId, session, { editDraft: true }); editable(ctx); requireCourseDraft(ctx);
    if (!['Draft', 'Reopened'].includes(ctx.schedule.status) || ctx.schedule.version !== input.expectedVersion) throw new ApiError(409, 'Open or refresh the editable draft before requesting removal.');
    const rules = await draftCourseRules(ctx, session);
    const candidate = rules.mandatoryItems.find(c => c.id === courseId);
    if (!candidate) throw new ApiError(409, 'This course is not an unresolved failed or unattended mandatory course.');
    if (rules.removals.some(r => ref(r.course) === courseId && ['Pending', 'Approved'].includes(r.status))) throw new ApiError(409, 'A pending or approved removal request already exists for this course and term.');
    let reason = details;
    if (input.reasonCategory === 'Makeup Eligibility') {
      enumeration(input.makeupAttempt, ['First Makeup', 'Second Makeup'], 'makeup attempt');
      if (!candidate.reasons.includes('Failed')) {
        throw new ApiError(409, 'Makeup eligibility applies to failed courses. Unattended courses are not eligible for a makeup-based removal request.');
      }
      const failures = [...rules.reasons.values()].filter(reasons => reasons.has('Failed')).length;
      if (input.makeupAttempt === 'Second Makeup' && (failures < 1 || failures > 2)) throw new ApiError(409, 'A second makeup is available only for a student with one or two failed courses.');
      reason = input.makeupAttempt + ': ' + details;
    } else if (input.makeupAttempt !== undefined) throw new ApiError(400, 'A makeup attempt applies only to makeup eligibility.');
    if (input.reasonCategory === 'Deferral (>157 hours)') {
      const completed = new Map();
      for (const row of academicResults(ctx.student, ctx.courses).filter(r => r.outcome === 'Passed')) completed.set(ref(row.courseId) || norm(row.courseCode), row.creditHours || 0);
      const completedHours = [...completed.values()].reduce((a, b) => a + b, 0);
      if (completedHours <= 157) throw new ApiError(409, 'Credit-hour deferral requires more than 157 completed hours.');
    }
    if (input.reasonCategory === 'Restricted Course Pair' && !/^(CSEN|MATH|PHYS)/.test(norm(candidate.code))) throw new ApiError(409, 'Restricted-pair requests apply to CS, Math or Physics courses. Identify the restricted pair in the reason.');
    await lockStudentAndTerm(ctx, session);
    const [removal] = await MandatoryRemovalRequest.create([{ student: ctx.student._id, advisor: actor._id, course: courseId, term: ctx.term._id,
      reasonCategory: input.reasonCategory, reasonDetails: reason, status: 'Pending' }], { session });
    await notifyCoordinators({ type: 'mandatoryRemoval', requestId: removal._id, studentId: ctx.student._id, session });
    ctx.schedule.version++;
    await ctx.schedule.save({ session });
    await audit(actor, ctx.student, ctx.schedule, 'Schedule Updated', session); editable(ctx);
  });
  return getDraftCourseSelection(actor, studentId);
}
export async function reviewMandatoryRemoval(actor, requestId, body) {
  staff(actor); requireActor(actor, ['Coordinator']);
  const id = objectId(requestId), input = bodyFields(body, ['decision', 'responseNote', 'expectedVersion']);
  enumeration(input.decision, ['Approved', 'Rejected'], 'request decision');
  const note = requestText(input.responseNote, 'Coordinator response note');
  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 0) throw new ApiError(400, 'The current request version is required.');
  await User.db.transaction(async session => {
    const request = await MandatoryRemovalRequest.findById(id).session(session);
    if (!request) throw new ApiError(404, 'Removal request not found.');
    const version = request.__v ?? 0;
    if (request.status !== 'Pending' || version !== input.expectedVersion) throw new ApiError(409, 'This request has already changed. Refresh the list.');
    const ctx = await context(actor, ref(request.student), session); editable(ctx); requireCourseDraft(ctx);
    if (ref(request.term) !== ref(ctx.term)) throw new ApiError(409, 'This request belongs to a different academic term.');
    if (input.decision === 'Approved' && ctx.schedule.status === 'Processed') throw new ApiError(409, 'A processed schedule must be reopened before approving removal.');
    const rules = await draftCourseRules(ctx, session);
    if (input.decision === 'Approved' && !rules.mandatoryItems.some(c => c.id === ref(request.course))) throw new ApiError(409, 'This course is no longer mandatory. Refresh and review the request.');
    await lockStudentAndTerm(ctx, session, input.decision === 'Approved' && ctx.schedule.status === 'Ready for Student Review' ? { $set: { workflowStatus: 'Draft', blockingStep: 'Schedule incomplete' } } : {});
    if (input.decision === 'Approved') {
      const course = ctx.courses.find(c => ref(c) === ref(request.course));
      const matches = row => ref(row.course) === ref(request.course) || (course && norm(row.courseCode) === norm(course.code));
      const removedSlots = ctx.schedule.assignedSlots.filter(matches);
      const seen = new Set();
      for (const slot of removedSlots) {
        const key = ref(slot.courseOffering) + ':' + ref(slot.slotId);
        if (seen.has(key)) continue; seen.add(key);
        const offering = await CourseOffering.findOne({ _id: slot.courseOffering, term: ctx.term._id }).session(session);
        const stored = offering?.slots.id(slot.slotId);
        if (!stored || ref(offering.course) !== ref(request.course) || !Number.isInteger(stored.assignedStudentCount) || stored.assignedStudentCount < 1 || stored.remainingCapacity !== stored.maxCapacity - stored.assignedStudentCount) throw new ApiError(409, 'The assigned slot capacity is inconsistent. Refresh or correct the offering before approving removal.');
        const released = await CourseOffering.updateOne({ _id: offering._id, __v: offering.__v,
          slots: { $elemMatch: { _id: stored._id, assignedStudentCount: stored.assignedStudentCount, remainingCapacity: stored.remainingCapacity } } },
          { $inc: { 'slots.$.assignedStudentCount': -1, 'slots.$.remainingCapacity': 1, __v: 1 } }, { session });
        if (released.modifiedCount !== 1) throw new ApiError(409, 'The slot changed. Refresh before approving removal.');
      }
      ctx.schedule.selectedCourses = ctx.schedule.selectedCourses.filter(row => !matches(row));
      ctx.schedule.assignedSlots = ctx.schedule.assignedSlots.filter(row => !matches(row));
      const total = registeredHours(ctx.schedule.selectedCourses);
      ctx.schedule.totalRegisteredHours = total; ctx.schedule.allowedCreditHours = rules.budget.baseAllowance;
      ctx.schedule.extraCreditHours = hours(Math.max(0, total - rules.budget.baseAllowance));
      ctx.schedule.remainingCreditHours = hours(Math.max(0, rules.budget.allowedHours - total));
      if (ctx.schedule.status === 'Ready for Student Review') ctx.schedule.status = 'Draft';
    }
    // Touch the schedule on rejection too, so concurrent edits cannot silently ignore the decision.
    ctx.schedule.version++; await ctx.schedule.save({ session });
    request.status = input.decision;
    request.coordinatorResponseNote = note;
    request.reviewedBy = actor._id;
    request.reviewedAt = new Date();
    request.__v = version + 1;
    await request.save({ session });
    await audit(actor, ctx.student, ctx.schedule, 'Schedule Updated', session); editable(ctx);
  });
  return listMandatoryRemovalRequests(actor);
}


async function projectRegistrationAvailability(ctx) {
  const denied = reason => ({ allowed: false, reason, draftBlockReason: reason });
  if (!ctx.value.availability.allowed) return denied(ctx.value.availability.reason);
  const blocked = projectScheduleBlock(ctx);
  if (blocked) return denied(blocked);
  if (ctx.schedule?.selectedCourses.some(isProject)) return denied('Bachelor Project is already registered.');
  if (!ctx.value.eligibility.eligible) return denied(ctx.value.eligibility.reason);
  if (!seasons.includes(ctx.term.season)) return denied('Bachelor Projects can only be added to Winter or Spring drafts.');
  try {
    await validateProjectCompanionState(ctx, ctx.schedule?.selectedCourses ?? [], null);
  } catch (error) {
    if (error.status !== 409) throw error;
    return denied(error.message);
  }
  const reason = projectSeasonRegistrationReason(ctx.selection?.season, ctx.term.season);
  return { allowed: !reason, reason, draftBlockReason: null };
}
