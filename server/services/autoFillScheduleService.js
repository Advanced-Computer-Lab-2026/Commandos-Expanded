import Schedule from '../models/Schedule.js';
import AcademicTerm from '../models/AcademicTerm.js';
import StudentPreference from '../models/StudentPreference.js';
import CourseOffering from '../models/CourseOffering.js';
import ActivityLog from '../models/ActivityLog.js';
import { ApiError } from '../utils/ApiError.js';
import { planAutoFill } from '../utils/autoFillSchedule.js';
import { draftRevision, loadValidationContext, inspectDraft, requireValidationStaff } from './scheduleValidationService.js';
import { getBachelorProjectContext } from './bachelorProjectService.js';
import { checkDeadline, assertTermEditable } from './academicTermService.js';

const slotIssues = new Set(['EXCESS_COMPONENT_SLOTS', 'ORPHAN_SLOT', 'DUPLICATE_SLOT', 'INVALID_SLOT',
  'UNAVAILABLE_SLOT', 'STALE_SLOT', 'INELIGIBLE_SLOT', 'CAPACITY_ISSUE', 'TIMETABLE_CLASH']);

export async function autoFillDraftSchedule(actor, studentId, body) {
  requireValidationStaff(actor);
  const version = draftRevision(body);
  const result = await Schedule.db.transaction(async session => {
    // Match manual draft editing permissions, without granting lifecycle rights.
    // The student lock serializes concurrent schedule and assignment changes.
    const ctx = await loadValidationContext(actor, studentId, session, { editDraft: true });
    if (ctx.schedule.status !== 'Draft') throw new ApiError(409, 'Auto-fill is available only when the schedule is Draft.');
    if (ctx.schedule.version !== version) throw new ApiError(409, 'The draft changed. Reload it before auto-filling.');
    if (!ctx.student.isActive) throw new ApiError(409, 'This student account is inactive.');
    checkDeadline(ctx.term, 'advising'); assertTermEditable(ctx.term);
    await AcademicTerm.updateOne({ _id: ctx.term._id, isCurrent: true }, { $inc: { __v: 1 } }, { session, timestamps: false });
    if (!ctx.schedule.selectedCourses.some(row => !row.isBachelorProject)) throw new ApiError(409, 'Select taught courses before auto-filling the schedule.');
    const existingIssue = inspectDraft(ctx).issues.find(issue => slotIssues.has(issue.code));
    if (existingIssue) throw new ApiError(409, `Correct the existing assigned slots first: ${existingIssue.message}`);
    const preference = await StudentPreference.findOne({ student: ctx.student._id, term: ctx.term._id }).session(session).lean();
    const plan = planAutoFill({ ...ctx, preference,
      offerings: ctx.offerings.filter(offering => offering.season === ctx.term.season && offering.academicYear === ctx.term.academicYear) });
    for (const slot of plan.slots) {
      const claimed = await CourseOffering.updateOne({ _id: slot.courseOffering, isPublished: true, term: ctx.term._id,
        slots: { $elemMatch: { _id: slot.slotId, remainingCapacity: { $gt: 0 } } } },
      { $inc: { 'slots.$.assignedStudentCount': 1, 'slots.$.remainingCapacity': -1, __v: 1 } }, { session });
      if (claimed.modifiedCount !== 1) throw new ApiError(409, 'A slot changed or became full. Reload the draft and try again.');
      ctx.schedule.assignedSlots.push(slot);
    }
    if (plan.slots.length) {
      // Recheck against the reserved live slots in the same transaction.
      ctx.offerings = await CourseOffering.find({ term: ctx.term._id }).session(session).lean();
      const checked = inspectDraft(ctx);
      const failure = checked.issues.find(issue => slotIssues.has(issue.code) || issue.code === 'MISSING_REQUIRED_SLOT');
      if (failure) throw new ApiError(409, failure.message);
      ctx.schedule.validationIssues = checked.issues.map(issue => issue.message);
      ctx.schedule.version++;
      await ctx.schedule.save({ session });
      await ActivityLog.create([{ student: ctx.student._id, studentId: ctx.student.studentId || String(ctx.student._id),
        action: 'Schedule Updated', scheduleVersion: ctx.schedule.version, staffMember: actor._id,
        staffFullName: actor.fullName, staffEmail: actor.email, staffRole: actor.role,
        metadata: { feature: 'Auto-fill Schedule', term: ctx.term._id, assignedMeetings: plan.slots.length, warnings: plan.warnings } }], { session });
      checkDeadline(ctx.term, 'advising'); assertTermEditable(ctx.term);
    }
    return { assignedMeetings: plan.slots.length, warnings: plan.warnings };
  });
  return { ...await getBachelorProjectContext(actor, studentId), autoFill: result };
}
