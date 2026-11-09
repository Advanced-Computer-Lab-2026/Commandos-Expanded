import ActivityLog from '../models/ActivityLog.js';
import { notifyStudent } from './studentNotificationService.js';

// Integration point for the owners of requirements 80–82. Call after their validated
// transition, in the SAME transaction, using the persisted schedule and actor.
export async function recordScheduleLifecycle({ schedule, student, actor, action, reason, session }) {
  const states = { 'Marked Ready for Student Review': ['Ready for Student Review', 'reviewReady'], 'Schedule Processed': ['Processed', 'processed'], 'Schedule Reopened': ['Draft', 'reopened'] };
  const spec = states[action];
  if (!session || !spec || schedule.scheduleType !== 'Advising' || schedule.status !== spec[0]
    || String(schedule.student) !== String(student._id) || !['Advisor','Coordinator'].includes(actor.role)) throw new Error('Invalid schedule lifecycle event');
  if (action === 'Schedule Reopened' && (typeof reason !== 'string' || !reason.trim())) throw new Error('A reopening reason is required');
  await ActivityLog.create([{ student: student._id, studentId: student.studentId || String(student._id), action,
    scheduleVersion: schedule.version, staffMember: actor._id, staffFullName: actor.fullName, staffEmail: actor.email, staffRole: actor.role,
    reopeningReason: action === 'Schedule Reopened' ? reason.trim() : null, metadata: { schedule: schedule._id, term: schedule.term, scheduleType: 'Advising' },
  }], { session });
  await notifyStudent({ studentId: student._id, event: spec[1], sourceId: schedule._id, revision: String(schedule.version),
    message: action === 'Schedule Reopened' ? `Your advising schedule was reopened: ${reason.trim()}` : `${action}. Open your schedule for details.`, session });
}
