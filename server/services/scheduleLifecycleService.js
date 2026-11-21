import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import ActivityLog from '../models/ActivityLog.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import MandatoryRemovalRequest from '../models/MandatoryRemovalRequest.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import FinancialReversalRequest from '../models/FinancialReversalRequest.js';
import { lockHourPolicy } from './extraHoursLimitService.js';
import { ApiError } from '../utils/ApiError.js';
import { bodyFields, objectId } from '../utils/adminValidation.js';
import { requireActor, requireScheduleManager } from '../utils/advisingRules.js';
import { assertTermEditable, checkDeadline } from './academicTermService.js';
import { getDraftCourseSelection, removeDraftCourse } from './bachelorProjectService.js';
import { recordScheduleLifecycle } from './scheduleLifecycleEvents.js';
import { draftRevision, loadValidationContext, inspectDraft, validationResult } from './scheduleValidationService.js';
import { extraHoursBlocker } from '../utils/scheduleWorkflowRules.js';

function staff(actor) {
  requireActor(actor, ['Advisor', 'Coordinator']);
  if (actor.isActive === false || (actor.role === 'Advisor' && actor.isAdvisingActive === false)) {
    throw new ApiError(403, 'This staff account is not available for advising.');
  }
}

// Req 72: share the draft editor's authoritative mandatory-course rules,
// transactional seat release, credit recalculation and audit history.
export async function removeCourseFromDraft(actor, studentId, courseId, body) {
  staff(actor);
  return removeDraftCourse(actor, studentId, courseId, body);
}

// Req 74: the editor persists individual course/slot edits as they happen.
// Reopening reads that same database record, including unfinished selections.
export async function getDraftSchedule(actor, studentId) {
  staff(actor);
  return getDraftCourseSelection(actor, studentId);
}

export async function saveDraftSchedule(actor, studentId, body) {
  staff(actor);
  const target = objectId(studentId);
  const input = bodyFields(body, ['expectedVersion']);
  if (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1) {
    throw new ApiError(400, 'The current draft version is required.');
  }

  await Schedule.db.transaction(async session => {
    const student = await User.findOne({ _id: target, role: 'Advising Student' }).session(session);
    if (!student) throw new ApiError(404, 'Advising student not found.');
    requireScheduleManager(actor, student);
    if (!student.isActive) throw new ApiError(409, 'This student account is inactive.');
    const terms = await AcademicTerm.find({ isCurrent: true }).limit(2).session(session);
    if (terms.length !== 1) {
      throw new ApiError(409, 'Exactly one current academic term must be configured.');
    }
    const term = terms[0];
    checkDeadline(term, 'advising');
    assertTermEditable(term);
    const schedule = await Schedule.findOne({ student: target, term: term._id }).session(session);
    if (!schedule) throw new ApiError(404, 'Create a draft schedule before saving it.');
    if (schedule.scheduleType !== 'Advising' || !['Draft', 'Reopened'].includes(schedule.status)) {
      throw new ApiError(409, 'Only an open draft or reopened advising schedule can be saved.');
    }
    if (schedule.version !== input.expectedVersion) {
      throw new ApiError(409, 'The draft changed. Refresh before saving.');
    }

    // Serialize against account deactivation and changes to the current term.
    const studentLock = await User.updateOne({ _id: target, isActive: true, role: 'Advising Student' },
      { $inc: { __v: 1 } }, { session, timestamps: false });
    const termLock = await AcademicTerm.updateOne({ _id: term._id, isCurrent: true },
      { $inc: { __v: 1 } }, { session, timestamps: false });
    if (studentLock.matchedCount !== 1 || termLock.matchedCount !== 1) {
      throw new ApiError(409, 'The student or current term changed. Refresh before saving.');
    }

    // No completeness check: empty drafts, missing courses, and missing slot
    // components are valid here. Preserve status, credits, seats and warnings.
    schedule.version += 1;
    await schedule.save({ session });
    await ActivityLog.create([{ student: student._id, studentId: student.studentId || String(student._id),
      action: 'Schedule Updated', scheduleVersion: schedule.version, staffMember: actor._id,
      staffFullName: actor.fullName, staffEmail: actor.email, staffRole: actor.role,
      metadata: { feature: 'Draft Schedule Persistence', schedule: schedule._id, term: term._id } }], { session });
    checkDeadline(term, 'advising');
    assertTermEditable(term);
  });
  return getDraftSchedule(actor, studentId);
}

async function lockContext({ student, term }, session, workflowStatus, blockingStep) {
  const termLock = await AcademicTerm.updateOne({ _id: term._id, isCurrent: true },
    { $inc: { __v: 1 } }, { session, timestamps: false });
  const studentLock = await User.updateOne({ _id: student._id, role: 'Advising Student', isActive: true },
    { $set: { workflowStatus, blockingStep }, $inc: { __v: 1 } }, { session, runValidators: true });
  if (termLock.matchedCount !== 1 || studentLock.matchedCount !== 1) {
    throw new ApiError(409, 'The student or current term changed. Refresh before continuing.');
  }
}

async function lockValidation(ctx, checked, session) {
  await lockHourPolicy(ctx.hourPolicy, session);
  // Concurrent catalogue, capacity, approval and transcript changes must cause
  // the transaction to retry validation against the authoritative records.
  await Course.updateMany({ _id: { $in: [...checked.referencedCourseIds].filter(Boolean) } },
    { $inc: { __v: 1 } }, { session, timestamps: false });
  await CourseOffering.updateMany({ _id: { $in: [...checked.referencedOfferingIds].filter(Boolean) } },
    { $inc: { __v: 1 } }, { session, timestamps: false });
  await ExtraHoursRequest.updateMany({ student: ctx.student._id, term: ctx.term._id },
    { $inc: { __v: 1 } }, { session, timestamps: false });
  await MandatoryRemovalRequest.updateMany({ student: ctx.student._id, term: ctx.term._id },
    { $inc: { __v: 1 } }, { session, timestamps: false });
}

function applyBudget(schedule, budget) {
  schedule.totalRegisteredHours = budget.totalRegisteredHours;
  schedule.allowedCreditHours = budget.baseAllowance;
  schedule.extraCreditHours = Math.round(Math.max(0, budget.totalRegisteredHours - budget.baseAllowance) * 1e6) / 1e6;
  schedule.remainingCreditHours = budget.remainingCreditHours;
}

// Preserve the existing Req 80 route, which imports this transition.
export async function markReadyForReview(actor, studentId, body) {
  staff(actor);
  const version = draftRevision(body);
  const result = await Schedule.db.transaction(async session => {
    const ctx = await loadValidationContext(actor, studentId, session);
    const { student, term, schedule } = ctx;
    checkDeadline(term, 'advising'); assertTermEditable(term);
    if (!['Draft', 'Reopened'].includes(schedule.status)) throw new ApiError(409, 'Only a draft or reopened schedule can be marked ready for review.');
    if (schedule.version !== version) throw new ApiError(409, 'The draft changed. Refresh before marking it ready for review.');
    if (!student.isActive) throw new ApiError(409, 'This student account is inactive.');
    const checked = inspectDraft(ctx);
    schedule.validationIssues = checked.issues.map(issue => issue.message);
    if (checked.issues.length) {
      schedule.increment();
      await schedule.save({ session });
      return validationResult(ctx, checked);
    }
    await lockValidation(ctx, checked, session);
    await lockContext(ctx, session, 'Ready for Student Review', 'Awaiting Student Review');
    schedule.status = 'Ready for Student Review';
    schedule.version += 1;
    applyBudget(schedule, checked.budget);
    await schedule.save({ session });
    await recordScheduleLifecycle({ schedule, student, actor, action: 'Marked Ready for Student Review', session });
    checkDeadline(term, 'advising'); assertTermEditable(term);
    return validationResult(ctx, checked);
  });
  if (!result.valid) throw new ApiError(409, 'Resolve all draft validation issues before marking the schedule ready for student review.', result);
  return result;
}

// Req 81: finalization revalidates the schedule and commits the workflow,
// processing metadata, audit entry and student notification atomically.
export async function processSchedule(actor, studentId, body) {
  staff(actor);
  const version = draftRevision(body);
  return Schedule.db.transaction(async session => {
    const ctx = await loadValidationContext(actor, studentId, session);
    const { student, term, schedule } = ctx;
    checkDeadline(term, 'advising'); assertTermEditable(term);
    if (!student.isActive) throw new ApiError(409, 'This student account is inactive.');
    if (schedule.version !== version) throw new ApiError(409, 'The schedule changed. Refresh before processing.');
    const scope = { student: student._id, term: term._id };
    const issues = [];
    if (await FinancialReversalRequest.exists({ ...scope, status: 'Pending' }).session(session)) {
      issues.push({ code: 'PENDING_FINANCIAL_REVERSAL', message: 'Resolve pending financial-reversal requests before processing.' });
    }
    if (await SlotChangeRequest.exists({ ...scope, schedule: schedule._id, status: 'Pending' }).session(session)) {
      issues.push({ code: 'PENDING_SLOT_CHANGE', message: 'Resolve all pending slot-change requests before processing.' });
    }
    if (await MandatoryRemovalRequest.exists({ ...scope, status: 'Pending' }).session(session)) {
      issues.push({ code: 'PENDING_APPROVAL', message: 'Resolve pending mandatory-course removal approvals before processing.' });
    }
    const requests = await ExtraHoursRequest.find(scope).session(session).lean();
    if (requests.some(request => extraHoursBlocker(request) === 'approval')) {
      issues.push({ code: 'PENDING_APPROVAL', message: 'Resolve pending extra-hours approvals before processing.' });
    }
    if (requests.some(request => ['choice', 'payment', 'inconsistent'].includes(extraHoursBlocker(request)))) {
      issues.push({ code: 'UNRESOLVED_SETTLEMENT', message: 'Complete the required payment or confirmed deferral and activate approved hours before processing.' });
    }
    const checked = inspectDraft(ctx);
    checked.issues.push(...issues);
    if (checked.issues.length) throw new ApiError(409, 'Resolve all blocking issues before processing the schedule.', validationResult(ctx, checked));
    await lockValidation(ctx, checked, session);
    await lockContext(ctx, session, 'Processed', null);
    schedule.status = 'Processed';
    schedule.version += 1;
    schedule.validationIssues = [];
    schedule.processedAt = new Date();
    schedule.processedBy = actor._id;
    applyBudget(schedule, checked.budget);
    schedule.increment(); // Detect concurrent student slot-change submissions.
    await schedule.save({ session });
    await recordScheduleLifecycle({ schedule, student, actor, action: 'Schedule Processed', session });
    checkDeadline(term, 'advising'); assertTermEditable(term);
    return { ...validationResult(ctx, checked), schedule: schedule.toObject() };
  });
}

// Req 82: Draft is authoritative for visibility and editability. Preserve
// assignments, seat reservations and processing history while adding a reason.
export async function reopenSchedule(actor, studentId, body) {
  staff(actor);
  const input = bodyFields(body, ['expectedVersion', 'reason']);
  const version = draftRevision({ expectedVersion: input.expectedVersion });
  if (typeof input.reason !== 'string' || !input.reason.trim() || input.reason.trim().length > 2000) {
    throw new ApiError(400, 'A reopening reason of at most 2000 characters is required.');
  }
  const target = objectId(studentId), reason = input.reason.trim();
  return Schedule.db.transaction(async session => {
    const student = await User.findOne({ _id: target, role: 'Advising Student' }).session(session);
    if (!student) throw new ApiError(404, 'Advising student not found.');
    requireScheduleManager(actor, student);
    if (!student.isActive) throw new ApiError(409, 'This student account is inactive.');
    const terms = await AcademicTerm.find({ isCurrent: true }).limit(2).session(session);
    if (terms.length !== 1) throw new ApiError(409, 'Exactly one current academic term must be configured.');
    const term = terms[0];
    checkDeadline(term, 'advising'); assertTermEditable(term);
    const schedule = await Schedule.findOne({ student: target, term: term._id, scheduleType: 'Advising' }).session(session);
    if (!schedule) throw new ApiError(404, 'Advising schedule not found.');
    if (schedule.status !== 'Processed') throw new ApiError(409, 'Only a processed advising schedule can be reopened.');
    if (schedule.version !== version) throw new ApiError(409, 'The schedule changed. Refresh before reopening.');
    await lockContext({ student, term }, session, 'Draft', 'Awaiting Draft Completion');
    schedule.status = 'Draft';
    schedule.reopeningReason = reason;
    schedule.version += 1;
    schedule.increment();
    await schedule.save({ session });
    await recordScheduleLifecycle({ schedule, student, actor, action: 'Schedule Reopened', reason, session });
    checkDeadline(term, 'advising'); assertTermEditable(term);
    return { studentId: String(target), termId: String(term._id), scheduleId: String(schedule._id),
      status: schedule.status, version: schedule.version, reopeningReason: reason, schedule: schedule.toObject() };
  });
}
