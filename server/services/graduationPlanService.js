import GraduationPlan from '../models/GraduationPlan.js';
import { notifyCoordinators } from './coordinatorNotificationService.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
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
 * Req 107 calls the shared validator again at submission, then atomically
 * changes the same owner's Private Draft to Submitted. The legacy governance
 * resubmission API delegates to this path. Req 113 returns rejection to Private
 * Draft, preserving history.
 * Req 114 reads only Accepted plans. Draft edits below never change decisions,
 * submittedAt, ownership, or history. No unfinished service is imported.
 */
const seasons = ['Winter', 'Spring', 'Summer'];
const advisor = actor => requireActor(actor, ['Advisor']);
const termKey = term => `${term.academicYear}:${term.termSeason}`;

async function planningContext(actor, studentId, session = null) {
  validateId(studentId);
  const { student, results } = await getAcademicRecord(actor, studentId, { session });
  const [current, catalogue, allowance] = await Promise.all([
    AcademicTerm.findOne({ isCurrent: true }).session(session).lean(),
    Course.find({ isDeleted: { $ne: true }, faculty: student.faculty,
      major: { $in: student.major ? [student.major, 'Both', 'None'] : ['Both', 'None'] } })
      .populate('prerequisites', 'code').sort({ code: 1 }).session(session).lean(),
    User.findById(studentId).select('creditHourAllowance academicStanding gpa').session(session).lean(),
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
  const schedule = await Schedule.findOne({ student: studentId, term: current._id }).select('selectedCourses').session(session).lean();
  const completed = completedResults(results);
  const completedCodes = new Set(completed.map(row => row.courseCode));
  const currentIds = new Set((schedule?.selectedCourses || []).map(row => id(row.course)));
  const currentCodes = new Set((schedule?.selectedCourses || []).map(row => row.courseCode).filter(Boolean));
  const remaining = catalogue.filter(course => !completedCodes.has(course.code)
    && !currentIds.has(id(course)) && !currentCodes.has(course.code));
  const failedIds = new Set((student.failedCourses || []).map(id));
  const failedCodes = new Set(results.filter(row => row.outcome === 'Failed').map(row => row.courseCode));
  const [exams, futureTerms, extraRequests] = await Promise.all([
    ExitExamRequest.find({ student: studentId, status: { $in: ['Pending', 'Approved', 'Rejected'] } })
      .select('course status coordinatorResponseNote createdAt').sort({ createdAt: -1, _id: -1 }).session(session).lean(),
    AcademicTerm.find().select('academicYear season').session(session).lean(),
    ExtraHoursRequest.find({ student: studentId, coordinatorDecision: 'Approved', isHoursActivated: true,
      settlementStatus: { $in: ['Paid', 'Deferred to Next Installment'] } }).select('term totalRequestedHours').session(session).lean(),
  ]);
  const examIds = new Set(exams.filter(exam => exam.status === 'Approved').map(exam => id(exam.course)));
  const latestExams = new Map();
  for (const exam of exams) if (!latestExams.has(id(exam.course))) latestExams.set(id(exam.course), exam);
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
  // Req 27: only published offerings can be used for graduation planning.
  // Course seasons alone do not prove that a repeat is actually available.
  const publishedOfferings = await CourseOffering.find({ course: { $in: remaining.map(course => course._id) },
    term: { $in: futureTerms.filter(term => terms.some(planned => planned.academicYear === term.academicYear
      && planned.termSeason === term.season)).map(term => term._id) }, isPublished: true }).select('course term').session(session).lean();
  return {
    student: { id: id(student), fullName: student.fullName, studentId: student.studentId, major: student.major, currentSemester: student.currentSemester },
    terms,
    remainingCourses: remaining.map(course => ({ id: id(course), code: course.code, name: course.name,
      creditHours: course.creditHours, offeringSeason: course.offeringSeason,
      prerequisiteCodes: [...new Set([...(course.prerequisiteCodes || []), ...(course.prerequisites || []).map(item => item?.code).filter(Boolean)])],
      availableTerms: terms.filter(planned => publishedOfferings.some(offering => id(offering.course) === id(course)
        && futureTerms.some(term => id(term) === id(offering.term) && term.academicYear === planned.academicYear && term.season === planned.termSeason)))
        .map(termKey),
      isFailed: failedIds.has(id(course)) || failedCodes.has(course.code),
      exitExamApproved: remaining.length === 1 && (failedIds.has(id(course)) || failedCodes.has(course.code)) && examIds.has(id(course)),
      exitExamStatus: latestExams.get(id(course))?.status ?? null,
      exitExamRejectionNote: !examIds.has(id(course)) && latestExams.get(id(course))?.status === 'Rejected'
        ? latestExams.get(id(course)).coordinatorResponseNote : null,
    })),
    satisfiedPrerequisiteCodes: [...new Set([...completedCodes, ...currentCodes,
      ...catalogue.filter(course => currentIds.has(id(course))).map(course => course.code)])].filter(Boolean),
    notice: 'The next three terms follow the current term. As in academic history, current registrations are excluded from remaining courses and are expected to finish before these planned terms. Incomplete plans can be saved privately.',
  };
}

export async function getGraduationPlanContext(actor, studentId) {
  advisor(actor);
  return planningContext(actor, studentId);
}

// Shared by requests (108), coordinator revalidation (109), and future student
// tracking (115). Catalogue seasons/prerequisites and activated term allowances
// come from the same source used by graduation-plan allocation (103/107).
export async function getExitExamEligibility(actor, studentId) {
  requireActor(actor, ['Advisor', 'Coordinator']);
  const context = await planningContext(actor, studentId);
  const course = context.remainingCourses.length === 1 ? context.remainingCourses[0] : null;
  if (course && (!Number.isFinite(course.creditHours) || course.creditHours < 0)) throw new ApiError(409, 'Invalid catalogue credit hours.');
  const prerequisitesMet = course?.prerequisiteCodes.every(code => context.satisfiedPrerequisiteCodes.includes(code));
  const springPlacement = course && prerequisitesMet && context.terms.some(term => term.termSeason === 'Spring' && course.creditHours <= term.creditHourLimit
    && course.availableTerms.includes(termKey(term))
    && (course.offeringSeason === term.termSeason || course.offeringSeason === 'All'
      || (course.offeringSeason === 'Both' && term.termSeason !== 'Summer')));
  const semester = context.student.currentSemester;
  const finalYearOrLater = Number.isSafeInteger(semester) && semester >= 9;
  const evenSemester = semester % 2 === 0;
  const winterCourse = course?.offeringSeason === 'Winter';
  const eligible = Boolean(course?.isFailed && finalYearOrLater && (evenSemester || winterCourse || !springPlacement));
  return { student: context.student, terms: context.terms, course, eligible,
    reason: !course ? 'The student must have exactly one remaining course.'
      : !course.isFailed ? 'The remaining course must be a failed course.'
        : !finalYearOrLater ? 'Exit-exam requests require Semester 9 or later.'
          : evenSemester ? `The student is in Semester ${semester} and has only one remaining failed course, so an exit exam may be requested.`
            : winterCourse ? `The student is in Semester ${semester} and the only remaining failed course is a Winter course, so an exit exam may be requested.`
              : springPlacement ? 'The only remaining failed course has a valid Spring placement. Assign it to Spring instead of requesting an exit exam.'
                : 'The only remaining failed course has no valid Spring placement, so an exit exam may be requested.' };
}

// Reusable by Req 107: strict=true rejects any missing remaining-course assignment.
export async function validateGraduationPlan(actor, studentId, input, strict = false, allowApprovedExitExam = false, { session = null } = {}) {
  requireActor(actor, ['Advisor', 'Coordinator']);
  const context = await planningContext(actor, studentId, session);
  if (!Array.isArray(input) || input.length > 3) throw new ApiError(400, 'Plan up to the next three terms.');
  // Req 107 explicitly permits the only unassigned failed course when approved.
  // Materialize that exemption in the submitted plan so Req 110/114 can show it.
  if (allowApprovedExitExam && context.remainingCourses.length === 1 && context.remainingCourses[0].exitExamApproved) {
    const course = context.remainingCourses[0];
    input = input.map(term => ({ ...term, courses: Array.isArray(term?.courses)
      ? term.courses.map(item => item?.course === course.id && (item.isExitExam === undefined || typeof item.isExitExam === 'boolean') ? { ...item, isExitExam: true } : item)
      : term?.courses }));
    if (!input.some(term => Array.isArray(term?.courses) && term.courses.some(item => item?.course === course.id))) {
      input = input.map(term => ({ ...term, courses: Array.isArray(term?.courses) ? [...term.courses] : term?.courses }));
      const first = input.find(term => termKey(term) === termKey(context.terms[0]));
      if (first && Array.isArray(first.courses)) first.courses.push({ course: course.id, isExitExam: true });
      else input.push({ ...context.terms[0], courses: [{ course: course.id, isExitExam: true }] });
    }
  }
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
      if (isExitExam && !course.exitExamApproved) throw new ApiError(400, course.exitExamStatus === 'Rejected'
        ? `${course.code}: the exit-exam request was rejected. Only an approved exit exam can replace a taught course; place this course in a valid planning term before submitting.`
        : 'Only the single remaining failed course with an approved exit exam can use that option.');
      if (!isExitExam && !(course.offeringSeason === raw.termSeason || course.offeringSeason === 'All'
        || (course.offeringSeason === 'Both' && raw.termSeason !== 'Summer'))) {
        throw new ApiError(400, `${course.code} is not offered in ${raw.termSeason}.`);
      }
      if (!isExitExam && !course.availableTerms.includes(termKey(raw))) throw new ApiError(400, `${course.code} has no published offering in ${raw.termSeason} ${raw.academicYear}.`);
      if (!Number.isFinite(course.creditHours) || course.creditHours < 0) throw new ApiError(409, 'Invalid catalogue credit hours.');
      seen.add(courseId);
      return { course: course.id, courseCode: course.code, creditHours: course.creditHours, isExitExam };
    });
    const totalCreditHours = courses.reduce((sum, course) => sum + course.creditHours, 0);
    // Exit exams earn credits but do not register a taught course in that term.
    const taughtHours = courses.filter(course => !course.isExitExam).reduce((sum, course) => sum + course.creditHours, 0);
    if (taughtHours > context.terms[position].creditHourLimit) throw new ApiError(400, `Credit-hour limit exceeded for ${raw.termSeason} ${raw.academicYear}.`);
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
  const rejectedUnassigned = unassignedCourses.filter(course => course.exitExamStatus === 'Rejected' && !course.exitExamApproved);
  if (strict && rejectedUnassigned.length) throw new ApiError(400,
    `${rejectedUnassigned.map(course => course.code).join(', ')}: the exit-exam request was rejected. Place ${rejectedUnassigned.length === 1 ? 'this course' : 'these courses'} in a valid planning term before submitting. You can still save an unfinished private draft.`);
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
  const validated = await validateGraduationPlan(actor, body.studentId, body.termsPlan, body.requireComplete === true, true);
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
  const validated = await validateGraduationPlan(actor, id(plan.student), body.termsPlan, body.requireComplete === true, true);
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

export async function submitGraduationPlan(actor, planId, body) {
  advisor(actor); validateId(planId);
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).some(key => !['updatedAt', 'termsPlan'].includes(key))) throw new ApiError(400, 'Invalid submission fields.');
  const draft = await GraduationPlan.findOne({ _id: planId, advisor: actor._id }).lean();
  if (!draft) throw new ApiError(404, 'Graduation plan not found for this advisor.');
  if (draft.status !== 'Private Draft') throw new ApiError(409, 'Only a private draft can be submitted.');
  const filter = revisionFilter(draft, body);
  const savedTerms = draft.termsPlan.map(term => ({ ...term, courses: term.courses.map(course => ({
    course: id(course.course), isExitExam: course.isExitExam === true,
  })) }));
  const validated = await validateGraduationPlan(actor, id(draft.student), body.termsPlan ?? savedTerms, true, true);
  return GraduationPlan.db.transaction(async session => {
    const plan = await GraduationPlan.findOneAndUpdate(filter, { $set: { termsPlan: validated.termsPlan,
      status: 'Submitted', submittedAt: new Date(), coordinatorDecision: null, coordinatorNote: '', reviewedBy: null, reviewedAt: null } },
    { returnDocument: 'after', runValidators: true, session });
    if (!plan) throw new ApiError(409, 'This draft changed or was already submitted. Reload before submitting.');
    await notifyCoordinators({ type: 'graduationPlan', requestId: plan._id, studentId: draft.student, revision: draft.updatedAt.toISOString(), session });
    return { plan };
  });
}

// Req 114 reads the exact Accepted state written by gradPlanGovernanceService
// (113). No deadline/current-term lookup and no private-draft or decision-history
// fields are exposed. Future lifecycle changes must retain this ownership gate.
export async function getMyAcceptedGraduationPlans(actor, query = {}) {
  requireActor(actor, ['Advising Student']);
  const page = query.page === undefined ? 1 : Number(query.page);
  if ((query.page !== undefined && (typeof query.page !== 'string' || !/^[1-9]\d*$/.test(query.page)))
    || !Number.isSafeInteger(page) || !Number.isSafeInteger((page - 1) * 20)) throw new ApiError(400, 'Invalid page.');
  const filter = { student: actor._id, status: 'Accepted' };
  const [records, total] = await Promise.all([
    GraduationPlan.find(filter).select('advisor termsPlan coordinatorNote reviewedBy reviewedAt submittedAt updatedAt')
      .populate({ path: 'advisor', model: User, select: 'fullName' })
      .populate({ path: 'reviewedBy', model: User, select: 'fullName' })
      .populate({ path: 'termsPlan.courses.course', model: Course, select: 'code name' })
      .sort({ reviewedAt: -1, _id: -1 }).skip((page - 1) * 20).limit(20).lean(),
    GraduationPlan.countDocuments(filter),
  ]);
  const plans = records.map(plan => ({
    id: id(plan), status: 'Accepted', advisorName: plan.advisor?.fullName || null,
    coordinatorName: plan.reviewedBy?.fullName || null, coordinatorNote: plan.coordinatorNote || '',
    acceptedAt: plan.reviewedAt || null, submittedAt: plan.submittedAt || null,
    termsPlan: (plan.termsPlan || []).map(term => ({
      id: id(term), academicYear: term.academicYear, termSeason: term.termSeason,
      totalCreditHours: Number.isFinite(term.totalCreditHours) ? term.totalCreditHours : null,
      courses: (term.courses || []).map(course => ({
        id: id(course), courseCode: course.courseCode || course.course?.code || 'Unavailable course',
        courseName: course.course?.name || null, creditHours: Number.isFinite(course.creditHours) ? course.creditHours : null,
        isExitExam: course.isExitExam === true,
      })),
    })).sort((a, b) => (a.academicYear || '').localeCompare(b.academicYear || '') || seasons.indexOf(a.termSeason) - seasons.indexOf(b.termSeason)),
  }));
  return { plans, total, page, limit: 20 };
}
