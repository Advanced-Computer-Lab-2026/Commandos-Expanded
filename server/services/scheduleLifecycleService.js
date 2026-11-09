import User from '../models/User.js';
import Schedule from '../models/Schedule.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import AcademicTerm from '../models/AcademicTerm.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import MandatoryRemovalRequest from '../models/MandatoryRemovalRequest.js';
import { ApiError } from '../utils/ApiError.js';
import { checkDeadline, assertTermEditable } from './academicTermService.js';
import { recordScheduleLifecycle } from './scheduleLifecycleEvents.js';
import { requireValidationStaff, draftRevision, loadValidationContext, inspectDraft, validationResult } from './scheduleValidationService.js';

// Req 80: validation, status, workflow, audit and notification commit together.
export async function markReadyForReview(actor, studentId, body) {
  requireValidationStaff(actor);
  const version = draftRevision(body);
  const result = await Schedule.db.transaction(async session => {
    const ctx = await loadValidationContext(actor, studentId, session);
    const { student, term, schedule } = ctx;
    checkDeadline(term, 'advising'); assertTermEditable(term);
    if (!['Draft', 'Reopened'].includes(schedule.status)) throw new ApiError(409, 'Only a draft or reopened schedule can be marked ready for review.');
    if (schedule.version !== version) throw new ApiError(409, 'The draft changed. Refresh before marking it ready for review.');
    if (!student.isActive) throw new ApiError(409, 'This student account is inactive.');
    const checked = inspectDraft(ctx);
    schedule.validationIssues = checked.issues.map(i => i.message);
    if (checked.issues.length) {
      schedule.increment();
      await schedule.save({ session });
      return validationResult(ctx, checked);
    }

    // Touch the authoritative dependencies so a concurrent offering edit,
    // transcript change, term switch or draft edit forces revalidation.
    await Course.updateMany({ _id: { $in: [...checked.referencedCourseIds].filter(Boolean) } },
      { $inc: { __v: 1 } }, { session, timestamps: false });
    await CourseOffering.updateMany({ _id: { $in: [...checked.referencedOfferingIds].filter(Boolean) } },
      { $inc: { __v: 1 } }, { session, timestamps: false });
    await ExtraHoursRequest.updateMany({ _id: { $in: ctx.approvals.map(a => a._id) } },
      { $inc: { __v: 1 } }, { session, timestamps: false });
    await MandatoryRemovalRequest.updateMany({ _id: { $in: ctx.removals.map(r => r._id) } },
      { $inc: { __v: 1 } }, { session, timestamps: false });
    const termLock = await AcademicTerm.updateOne({ _id: term._id, isCurrent: true },
      { $inc: { __v: 1 } }, { session, timestamps: false });
    const studentLock = await User.updateOne({ _id: student._id, role: 'Advising Student', isActive: true },
      { $set: { workflowStatus: 'Ready for Student Review', blockingStep: 'Awaiting Student Review' }, $inc: { __v: 1 } }, { session, runValidators: true });
    if (termLock.matchedCount !== 1 || studentLock.matchedCount !== 1) throw new ApiError(409, 'The student or current term changed. Refresh before continuing.');
    schedule.status = 'Ready for Student Review';
    schedule.version += 1;
    schedule.totalRegisteredHours = checked.budget.totalRegisteredHours;
    schedule.allowedCreditHours = checked.budget.baseAllowance;
    schedule.extraCreditHours = Math.round(Math.max(0, checked.budget.totalRegisteredHours - checked.budget.baseAllowance) * 1e6) / 1e6;
    schedule.remainingCreditHours = checked.budget.remainingCreditHours;
    await schedule.save({ session });
    await recordScheduleLifecycle({ schedule, student, actor, action: 'Marked Ready for Student Review', session });
    checkDeadline(term, 'advising'); assertTermEditable(term);
    return validationResult(ctx, checked);
  });
  if (!result.valid) throw new ApiError(409, 'Resolve all draft validation issues before marking the schedule ready for student review.', result);
  return result;
}
