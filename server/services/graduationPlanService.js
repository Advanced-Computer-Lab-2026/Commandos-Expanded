import GraduationPlan from '../models/GraduationPlan.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import Schedule from '../models/Schedule.js';
import User from '../models/User.js';
import ExitExamRequest from '../models/ExitExamRequest.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import { getAcademicRecord } from './academicRecordService.js';
import { completedResults } from '../utils/academicRecords.js';
import { requireActor, validateId, referenceId as id } from '../utils/advisingRules.js';
import { ApiError } from '../utils/ApiError.js';

/* Shared contracts with the workload's other target files:
 * Req 53/59 academic records/User provide remaining-course inputs and allowance.
 * Req 108/109 exitExamService writes ExitExamRequest(student, course, status).
 * Req 83/87/90+ extraHoursWorkflowService and settlement services write term-scoped
 * approved ExtraHoursRequest records; only activated, paid/deferred hours count.
 * Req 107 must call validateGraduationPlan(actor, studentId, termsPlan, true)
 * again at submission, then atomically change this same owner's Private Draft
 * to Submitted. Req 113 returns rejection to Private Draft, preserving history.
 * Req 114 reads only Accepted plans. Draft edits below never change decisions,
 * submittedAt, ownership, or history. No unfinished service is imported.
 */
const seasons = ['Winter', 'Spring', 'Summer'];
const advisor = actor => requireActor(actor, ['Advisor']);
const termKey = term => `${term.academicYear}:${term.termSeason}`;

export async function getGraduationPlanContext(actor, studentId) {
  advisor(actor);
  validateId(studentId);
  const { student, results } = await getAcademicRecord(actor, studentId);
  const [current, catalogue, allowance] = await Promise.all([
    AcademicTerm.findOne({ isCurrent: true }).lean(),
    Course.find({ isDeleted: { $ne: true }, faculty: student.faculty,
      major: { $in: student.major ? [student.major, 'Both', 'None'] : ['Both', 'None'] } })
      .populate('prerequisites', 'code').sort({ code: 1 }).lean(),
    User.findById(studentId).select('creditHourAllowance academicStanding gpa').lean(),
  ]);
  if (!current || !/^\d{4}\/\d{4}$/.test(current.academicYear)
    || Number(current.academicYear.slice(5)) !== Number(current.academicYear.slice(0, 4)) + 1
    || !seasons.includes(current.season)) throw new ApiError(409, 'Configure one current academic term before planning.');
  if (!Number.isFinite(allowance?.creditHourAllowance) || allowance.creditHourAllowance < 0) {
    throw new ApiError(409, 'The student credit-hour allowance must be calculated before planning.');
  }
  const probation = allowance.academicStanding === 'Probation' || allowance.gpa >= 3.7;
  // Req 59's stored allowance may be stricter; a legacy default must not bypass
  // the documented semester/probation ceiling while that feature is completed.
  const semester = student.currentSemester;
  const standard = semester >= 8 ? 24 : semester === 7 ? 28 : semester >= 5 ? 30 : 34;
  const standardLimit = probation ? Math.ceil(standard * 0.75) : standard;
  const baseLimit = Math.min(standardLimit, allowance.creditHourAllowance);
  const schedule = await Schedule.findOne({ student: studentId, term: current._id }).select('selectedCourses').lean();
  const completed = completedResults(results);
  const completedCodes = new Set(completed.map(row => row.courseCode));
  const currentIds = new Set((schedule?.selectedCourses || []).map(row => id(row.course)));
  const currentCodes = new Set((schedule?.selectedCourses || []).map(row => row.courseCode).filter(Boolean));
  const remaining = catalogue.filter(course => !completedCodes.has(course.code)
    && !currentIds.has(id(course)) && !currentCodes.has(course.code));
  const failedIds = new Set((student.failedCourses || []).map(id));
  const failedCodes = new Set(results.filter(row => row.outcome === 'Failed').map(row => row.courseCode));
  const [exams, futureTerms, extraRequests] = await Promise.all([
    ExitExamRequest.find({ student: studentId, status: 'Approved' }).select('course').lean(),
    AcademicTerm.find().select('academicYear season').lean(),
    ExtraHoursRequest.find({ student: studentId, coordinatorDecision: 'Approved', isHoursActivated: true,
      settlementStatus: { $in: ['Paid', 'Deferred to Next Installment'] } }).select('term totalRequestedHours').lean(),
  ]);
  const examIds = new Set(exams.map(exam => id(exam.course)));
  const terms = [];
  let year = Number(current.academicYear.slice(0, 4)), seasonIndex = seasons.indexOf(current.season);
  for (let index = 0; index < 3; index++) {
    seasonIndex++;
    if (seasonIndex === 3) { seasonIndex = 0; year++; }
    const term = { academicYear: `${year}/${year + 1}`, termSeason: seasons[seasonIndex] };
    const matchingIds = new Set(futureTerms.filter(item => item.academicYear === term.academicYear
      && item.season === term.termSeason).map(id));
    const extra = probation ? 0 : extraRequests.filter(item => matchingIds.has(id(item.term)))
      .reduce((sum, item) => sum + (Number.isFinite(item.totalRequestedHours) && item.totalRequestedHours > 0 ? item.totalRequestedHours : 0), 0);
    terms.push({ ...term, creditHourLimit: Math.min(34, baseLimit + extra) });
  }
  return {
    student: { id: id(student), fullName: student.fullName, studentId: student.studentId },
    terms,
    remainingCourses: remaining.map(course => ({ id: id(course), code: course.code, name: course.name,
      creditHours: course.creditHours, offeringSeason: course.offeringSeason,
      prerequisiteCodes: [...new Set([...(course.prerequisiteCodes || []), ...(course.prerequisites || []).map(item => item?.code).filter(Boolean)])],
      exitExamApproved: remaining.length === 1 && (failedIds.has(id(course)) || failedCodes.has(course.code)) && examIds.has(id(course)),
    })),
    satisfiedPrerequisiteCodes: [...new Set([...completedCodes, ...currentCodes,
      ...catalogue.filter(course => currentIds.has(id(course))).map(course => course.code)])].filter(Boolean),
    notice: 'The next three terms follow the current term. As in academic history, current registrations are excluded from remaining courses and are expected to finish before these planned terms. Incomplete plans can be saved privately.',
  };
}

// Reusable by Req 107: strict=true rejects any missing remaining-course assignment.
export async function validateGraduationPlan(actor, studentId, input, strict = false) {
  const context = await getGraduationPlanContext(actor, studentId);
  if (!Array.isArray(input) || input.length > 3) throw new ApiError(400, 'Plan up to the next three terms.');
  const available = new Map(context.remainingCourses.map(course => [course.id, course]));
  const seen = new Set(), termSeen = new Set(), normalized = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.courses)) throw new ApiError(400, 'Invalid planned term.');
    const position = context.terms.findIndex(term => termKey(term) === termKey(raw));
    if (position < 0 || termSeen.has(position)) throw new ApiError(400, 'Use each of the next three terms at most once.');
    termSeen.add(position);
    const courses = raw.courses.map(item => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new ApiError(400, 'Invalid planned course.');
      const courseId = typeof item.course === 'string' ? item.course : '';
      const course = available.get(courseId);
      if (!course || seen.has(courseId)) throw new ApiError(400, 'Select each remaining course at most once.');
      if (item.isExitExam !== undefined && typeof item.isExitExam !== 'boolean') throw new ApiError(400, 'Invalid exit-exam selection.');
      const isExitExam = item.isExitExam === true;
      if (isExitExam && !course.exitExamApproved) throw new ApiError(400, 'Only the single remaining failed course with an approved exit exam can use that option.');
      if (!isExitExam && !(course.offeringSeason === raw.termSeason || course.offeringSeason === 'All'
        || (course.offeringSeason === 'Both' && raw.termSeason !== 'Summer'))) {
        throw new ApiError(400, `${course.code} is not offered in ${raw.termSeason}.`);
      }
      if (!Number.isFinite(course.creditHours) || course.creditHours < 0) throw new ApiError(409, 'Invalid catalogue credit hours.');
      seen.add(courseId);
      return { course: course.id, courseCode: course.code, creditHours: course.creditHours, isExitExam };
    });
    const totalCreditHours = courses.reduce((sum, course) => sum + course.creditHours, 0);
    if (totalCreditHours > context.terms[position].creditHourLimit) throw new ApiError(400, `Credit-hour limit exceeded for ${raw.termSeason} ${raw.academicYear}.`);
    normalized.push({ termSeason: raw.termSeason, academicYear: raw.academicYear, courses, totalCreditHours, position });
  }
  normalized.sort((a, b) => a.position - b.position);
  const satisfied = new Set(context.satisfiedPrerequisiteCodes);
  for (const term of normalized) {
    for (const planned of term.courses) {
      const course = available.get(planned.course);
      if (!planned.isExitExam && course.prerequisiteCodes.some(code => !satisfied.has(code))) {
        throw new ApiError(400, `${course.code} requires its prerequisites in a previous term.`);
      }
    }
    for (const planned of term.courses) satisfied.add(planned.courseCode);
  }
  const unassignedCourses = context.remainingCourses.filter(course => !seen.has(course.id));
  if (strict && unassignedCourses.length) throw new ApiError(400, 'Assign every remaining course before finalizing the plan.');
  return { termsPlan: normalized.map(({ position: _position, ...term }) => term),
    unassignedCourses, complete: unassignedCourses.length === 0, context };
}

function cleanBody(body, create) {
  const allowed = create ? ['studentId', 'termsPlan', 'requireComplete'] : ['termsPlan', 'requireComplete', 'updatedAt'];
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !allowed.includes(key))
    || (body.requireComplete !== undefined && typeof body.requireComplete !== 'boolean')) throw new ApiError(400, 'Invalid draft fields.');
}

export async function listMyGraduationDrafts(actor) {
  advisor(actor);
  const plans = await GraduationPlan.find({ advisor: actor._id, status: 'Private Draft' })
    .populate('student', 'fullName studentId').sort({ updatedAt: -1, _id: -1 }).lean();
  return { plans };
}

export async function getMyGraduationDraft(actor, planId) {
  advisor(actor); validateId(planId);
  const plan = await GraduationPlan.findOne({ _id: planId, advisor: actor._id, status: 'Private Draft' }).lean();
  if (!plan) throw new ApiError(404, 'Private draft not found for this advisor.');
  return { plan, context: await getGraduationPlanContext(actor, id(plan.student)) };
}

export async function createGraduationDraft(actor, body) {
  advisor(actor); cleanBody(body, true); validateId(body.studentId);
  const validated = await validateGraduationPlan(actor, body.studentId, body.termsPlan, body.requireComplete === true);
  const plan = await GraduationPlan.create({ student: body.studentId, advisor: actor._id,
    status: 'Private Draft', termsPlan: validated.termsPlan });
  return { plan, complete: validated.complete, unassignedCourses: validated.unassignedCourses };
}

function revisionFilter(plan, body) {
  if (typeof body.updatedAt !== 'string' || !Number.isFinite(new Date(body.updatedAt).getTime())
    || new Date(body.updatedAt).getTime() !== new Date(plan.updatedAt).getTime()) throw new ApiError(409, 'This plan changed. Reload before editing or deleting it.');
  return { _id: plan._id, advisor: plan.advisor, status: 'Private Draft', updatedAt: plan.updatedAt };
}

export async function updateGraduationDraft(actor, planId, body) {
  advisor(actor); cleanBody(body, false);
  validateId(planId);
  const plan = await GraduationPlan.findOne({ _id: planId, advisor: actor._id, status: 'Private Draft' }).lean();
  if (!plan) throw new ApiError(404, 'Private draft not found for this advisor.');
  const filter = revisionFilter(plan, body);
  const validated = await validateGraduationPlan(actor, id(plan.student), body.termsPlan, body.requireComplete === true);
  const updated = await GraduationPlan.findOneAndUpdate(filter, { $set: { termsPlan: validated.termsPlan } },
    { returnDocument: 'after', runValidators: true });
  if (!updated) throw new ApiError(409, 'This plan changed or was submitted. Reload before editing.');
  return { plan: updated, complete: validated.complete, unassignedCourses: validated.unassignedCourses };
}

export async function deleteGraduationDraft(actor, planId, body) {
  advisor(actor);
  if (!body || Object.keys(body).some(key => key !== 'updatedAt')) throw new ApiError(400, 'Provide the draft revision only.');
  // No context/deadline lookup: an obsolete draft can still be deleted by its owner.
  validateId(planId);
  const plan = await GraduationPlan.findOne({ _id: planId, advisor: actor._id, status: 'Private Draft' }).lean();
  if (!plan) throw new ApiError(404, 'Private draft not found for this advisor.');
  const removed = await GraduationPlan.findOneAndDelete(revisionFilter(plan, body));
  if (!removed) throw new ApiError(409, 'This plan changed or was submitted. Reload before deleting.');
}
