import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import ActivityLog from '../models/ActivityLog.js';
import { ApiError } from '../utils/ApiError.js';
import { bodyFields, objectId } from '../utils/adminValidation.js';
import { requireActor } from '../utils/advisingRules.js';
import { assertTermEditable, checkDeadline } from './academicTermService.js';
import { getDraftCourseSelection, removeDraftCourse } from './bachelorProjectService.js';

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
