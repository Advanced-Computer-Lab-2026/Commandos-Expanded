import { randomUUID } from 'node:crypto';
import { runCalendarSyncJobs } from './calendarSyncService.js';
import { runMeetingReminders } from './meetingReminderService.js';
import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import Notification from '../models/Notification.js';
import ProbationEmailDelivery from '../models/ProbationEmailDelivery.js';
import { sendProbationWarningEmail } from './probationEmailService.js';
import { allowedEmailRecipients, isEmailRecipientAllowed } from '../utils/emailRecipientPolicy.js';

const DAY = 86400000;
const eligibleStudent = { role: 'Advising Student', isActive: true, academicStanding: 'Probation', consecutiveProbationCount: { $gte: 2 } };

async function insertNotification(recipientId, eventKey, values) {
  try {
    await Notification.updateOne({ recipientId, eventKey }, { $setOnInsert: values }, { upsert: true });
  } catch (error) {
    // Another worker may have won the unique recipient/event insert.
    if (error.code !== 11000) throw error;
  }
}

export async function runDeadlineReminders(now = new Date(), { recipient = null, loginId = null } = {}) {
  if (recipient && (!recipient.isActive || !['Advisor', 'Coordinator'].includes(recipient.role)
    || (recipient.role === 'Advisor' && recipient.isAdvisingActive === false))) return [];
  const reminders = [];
  const terms = await AcademicTerm.find({ isCurrent: true, advisingDeadline: { $gt: now,
    ...(!loginId ? { $lte: new Date(now.getTime() + 7 * DAY) } : {}) } }).lean();
  for (const term of terms) {
    const window = new Date(term.advisingDeadline).getTime() - now.getTime() <= DAY ? '1-day' : '7-day';
    const advisors = await User.find({ role: 'Advisor', isActive: true, isAdvisingActive: true,
      ...(recipient?.role === 'Advisor' ? { _id: recipient._id } : {}) }).select('_id').lean();
    const advisorIds = new Set(advisors.map(a => String(a._id)));
    const students = await User.find({ role: 'Advising Student', isActive: true, assignedAdvisor: { $in: advisors.map(a => a._id) } })
      .select('_id fullName studentId assignedAdvisor').lean();
    const byStudent = new Map(students.map(s => [String(s._id), s]));
    const schedules = await Schedule.find({ term: term._id, scheduleType: 'Advising', status: { $in: ['Draft', 'Reopened', 'Ready for Student Review'] },
      student: { $in: students.map(s => s._id) } }).select('_id student').lean();
    const key = `deadline:${term._id}:${new Date(term.advisingDeadline).toISOString()}:${loginId ? `login:${loginId}` : window}`;
    const deadline = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(term.advisingDeadline));
    for (const schedule of recipient?.role === 'Coordinator' ? [] : schedules) {
      const student = byStudent.get(String(schedule.student));
      if (!student || !advisorIds.has(String(student.assignedAdvisor))) continue;
      const values = {
        category: 'Deadline Reminder', title: 'Open advising schedule deadline reminder',
        message: `${student.fullName}${student.studentId ? ` (${student.studentId})` : ''} has an open schedule for ${term.name}. Advising closes ${deadline} (Africa/Cairo).`,
        actionLink: `/advisor/advising-students/${student._id}`, isRead: false,
      };
      if (!loginId) await insertNotification(student.assignedAdvisor, `${key}:${schedule._id}`, values);
      reminders.push(values);
    }
    if (schedules.length && recipient?.role !== 'Advisor') {
      const coordinators = await User.find({ role: 'Coordinator', isActive: true,
        ...(recipient ? { _id: recipient._id } : {}) }).select('_id').lean();
      for (const coordinator of coordinators) {
        const values = {
        category: 'Deadline Reminder', title: 'Open advising schedules require attention',
        message: `${schedules.length} assigned advising schedule(s) remain open for ${term.name}. Advising closes ${deadline} (Africa/Cairo).`,
        actionLink: '/coordinator/students?studentType=Advising%20Student', isRead: false,
        };
        if (!loginId) await insertNotification(coordinator._id, key, values);
        reminders.push(values);
      }
    }
  }
  if (loginId && recipient && reminders.length) {
    const combined = {
      category: 'Deadline Reminder', title: 'Advising deadline reminder',
      message: reminders.map(reminder => reminder.message).join('\n\n'),
      actionLink: reminders.length === 1 ? reminders[0].actionLink
        : recipient.role === 'Advisor' ? '/advisor/advising-students' : '/coordinator/students?studentType=Advising%20Student',
      isRead: false,
    };
    await insertNotification(recipient._id, `deadline:login:${loginId}`, combined);
    return [combined];
  }
  return reminders;
}

export async function runProbationWarnings(now = new Date(), sendEmail = sendProbationWarningEmail) {
  const endedTerms = await AcademicTerm.find({ termEndDate: { $lte: now } }).select('_id').lean();
  const students = await User.find({ ...eligibleStudent, email: { $in: allowedEmailRecipients() }, probationAssessmentTerm: { $in: endedTerms.map(t => t._id) } }).select('_id probationAssessmentTerm').lean();
  await ProbationEmailDelivery.updateMany({ student: { $in: students.map(student => student._id) }, status: 'Suppressed' },
    { $set: { status: 'Pending', nextAttemptAt: now }, $unset: { lastError: 1 } });
  for (const student of students) {
    try {
      await ProbationEmailDelivery.updateOne({ student: student._id, assessmentTerm: student.probationAssessmentTerm },
        { $setOnInsert: { status: 'Pending', nextAttemptAt: now } }, { upsert: true });
    } catch (error) { if (error.code !== 11000) throw error; }
  }
  // Snapshot candidates so a failed email is attempted at most once in this pass.
  const candidates = await ProbationEmailDelivery.find({ $or: [
    { status: 'Pending', nextAttemptAt: { $lte: now } }, { status: 'Sending', leaseUntil: { $lte: now } },
  ] }).select('_id').lean();
  for (const candidate of candidates) {
    const leaseToken = randomUUID();
    const job = await ProbationEmailDelivery.findOneAndUpdate({ _id: candidate._id, $or: [
      { status: 'Pending', nextAttemptAt: { $lte: now } }, { status: 'Sending', leaseUntil: { $lte: now } },
    ] }, { $set: { status: 'Sending', leaseToken, leaseUntil: new Date(now.getTime() + 5 * 60000) }, $inc: { attempts: 1 } }, { returnDocument: 'after' }).lean();
    if (!job) continue;
    try {
      const student = await User.findOne({ _id: job.student, ...eligibleStudent, probationAssessmentTerm: job.assessmentTerm }).select('email fullName').lean();
      const completedAssessment = await AcademicTerm.exists({ _id: job.assessmentTerm, termEndDate: { $lte: now } });
      // Keep obsolete assessments pending without emailing; a later pass can recheck corrected data.
      if (!student || !completedAssessment) {
        await ProbationEmailDelivery.updateOne({ _id: job._id, leaseToken }, { $set: { status: 'Pending', nextAttemptAt: new Date(now.getTime() + DAY) }, $unset: { leaseToken: 1, leaseUntil: 1 } });
        continue;
      }
      if (!isEmailRecipientAllowed(student.email)) {
        await ProbationEmailDelivery.updateOne({ _id: job._id, leaseToken }, { $set: { status: 'Suppressed',
          lastError: 'Recipient is not in EMAIL_RECIPIENT_ALLOWLIST.' }, $unset: { leaseToken: 1, leaseUntil: 1 } });
        continue;
      }
      await sendEmail(student);
      await ProbationEmailDelivery.updateOne({ _id: job._id, leaseToken }, { $set: { status: 'Sent', sentAt: now }, $unset: { leaseToken: 1, leaseUntil: 1, lastError: 1 } });
    } catch {
      await ProbationEmailDelivery.updateOne({ _id: job._id, leaseToken }, { $set: { status: 'Pending',
        nextAttemptAt: new Date(now.getTime() + Math.min(60, 5 * 2 ** Math.min(job.attempts - 1, 4)) * 60000),
        lastError: 'Email delivery failed; check SMTP configuration and delivery logs.' }, $unset: { leaseToken: 1, leaseUntil: 1 } });
    }
  }
}

export function startNotificationJobs({ intervalMs = 60000, onError = () => console.error('Notification background job failed; it will retry.') } = {}) {
  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try {
      // Keep one job's failure from suppressing the other job.
      const results = await Promise.allSettled([runDeadlineReminders(), runProbationWarnings(), runCalendarSyncJobs(), runMeetingReminders()]);
      for (const result of results) if (result.status === 'rejected') onError();
    } finally { running = false; }
  }
  void tick();
  const timer = setInterval(() => { void tick(); }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
