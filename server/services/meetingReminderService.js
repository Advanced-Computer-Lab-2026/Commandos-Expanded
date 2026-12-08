import nodemailer from 'nodemailer';
import { randomUUID } from 'node:crypto';
import { AdvisingMeeting, MeetingReminder } from '../models/AdvisingMeeting.js';
import User from '../models/User.js';
import Notification from '../models/Notification.js';
import { isEmailRecipientAllowed, suppressedEmailDelivery } from '../utils/emailRecipientPolicy.js';
import { HOUR, id } from '../utils/meetingRules.js';

export async function sendMeetingReminderEmail(recipient, meeting) {
  if (!isEmailRecipientAllowed(recipient.email)) return suppressedEmailDelivery();
  const { SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM } = process.env, port = Number(process.env.SMTP_PORT || 587);
  if (!SMTP_HOST?.trim() || !SMTP_USER?.trim() || !SMTP_PASS || !MAIL_FROM?.trim() || /[\r\n]/.test(MAIL_FROM)
    || !Number.isInteger(port) || port < 1 || port > 65535 || port === 25) throw new Error('Meeting reminder email is not configured.');
  const transport = nodemailer.createTransport({ host: SMTP_HOST.trim(), port, secure: port === 465, requireTLS: port !== 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 });
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(meeting.startsAt);
  try {
    const result = await transport.sendMail({ from: MAIL_FROM, to: recipient.email, subject: 'GUC advising meeting reminder',
      text: `Dear ${recipient.fullName},\n\nYour ${meeting.topic} meeting starts ${time} (Africa/Cairo).\n${meeting.mode}: ${meeting.mode === 'In Person' ? meeting.room : meeting.customLink}\n\nView your appointment in the advising portal.`,
    });
    if (result.rejected?.length || !result.accepted?.length) throw new Error('Meeting reminder email was not accepted.');
    return { sent: true };
  } finally { transport.close(); }
}

export async function runMeetingReminders(now = new Date(), sendEmail = sendMeetingReminderEmail) {
  const meetings = await AdvisingMeeting.find({ status: 'Booked', startsAt: { $gt: now, $lte: new Date(+now + 24 * HOUR) } }).lean();
  for (const meeting of meetings) {
    const hoursBefore = +meeting.startsAt - +now <= HOUR ? 1 : 24;
    // The booking confirmation covers reminders whose scheduled time predates the booking.
    if (meeting.createdAt > new Date(+meeting.startsAt - hoursBefore * HOUR)) continue;
    const student = await User.exists({ _id: meeting.student, role: 'Advising Student', isActive: true, assignedAdvisor: meeting.advisor });
    const advisor = await User.exists({ _id: meeting.advisor, role: 'Advisor', isActive: true, isAdvisingActive: { $ne: false } });
    if (!student || !advisor) continue;
    for (const recipient of [meeting.student, meeting.advisor]) {
      try { await MeetingReminder.updateOne({ meeting: meeting._id, version: meeting.reminderVersion, hoursBefore, recipient }, { $setOnInsert: { nextAttemptAt: now } }, { upsert: true }); }
      catch (error) { if (error.code !== 11000) throw error; }
    }
  }
  const candidates = await MeetingReminder.find({ status: 'Pending', attempts: { $lt: 5 }, nextAttemptAt: { $lte: now } }).select('_id').limit(100).lean();
  for (const candidate of candidates) {
    const leaseToken = randomUUID();
    const reminder = await MeetingReminder.findOneAndUpdate({ _id: candidate._id, status: 'Pending', attempts: { $lt: 5 }, nextAttemptAt: { $lte: now },
      $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }] }, { $set: { leaseToken, leaseUntil: new Date(+now + 60000) } }, { returnDocument: 'after' }).lean();
    if (!reminder) continue;
    const selector = { _id: reminder._id, leaseToken };
    try {
      const meeting = await AdvisingMeeting.findOne({ _id: reminder.meeting, reminderVersion: reminder.version, status: 'Booked', startsAt: { $gt: now } }).lean();
      const recipient = await User.findOne({ _id: reminder.recipient, isActive: true }).select('role fullName email assignedAdvisor isAdvisingActive').lean();
      const currentStudent = meeting && await User.exists({ _id: meeting.student, role: 'Advising Student', isActive: true, assignedAdvisor: meeting.advisor });
      if (!meeting || !recipient || !currentStudent || (recipient.role === 'Advisor' && recipient.isAdvisingActive === false)) {
        await MeetingReminder.updateOne(selector, { $set: { status: 'Suppressed' }, $unset: { leaseToken: 1, leaseUntil: 1 } });
        continue;
      }
      const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(meeting.startsAt);
      await Notification.updateOne({ recipientId: recipient._id, eventKey: `meeting-reminder:${id(meeting)}:${meeting.reminderVersion}:${reminder.hoursBefore}` }, { $setOnInsert: {
        category: 'Advising Meeting', title: 'Upcoming advising meeting', message: `${meeting.topic} · ${time} (Cairo). ${meeting.mode === 'In Person' ? meeting.room : meeting.customLink}`,
        actionLink: recipient.role === 'Advisor' ? '/advisor/meetings' : '/student/meetings', isRead: false,
      } }, { upsert: true });
      await MeetingReminder.updateOne(selector, { $set: { inAppSent: true } });
      const result = await sendEmail(recipient, meeting);
      await MeetingReminder.updateOne(selector, { $set: { status: result?.skipped ? 'Suppressed' : 'Sent' }, $unset: { leaseToken: 1, leaseUntil: 1 } });
    } catch {
      await MeetingReminder.updateOne(selector, { $inc: { attempts: 1 }, $set: { nextAttemptAt: new Date(+now + 5 * 60000) }, $unset: { leaseToken: 1, leaseUntil: 1 } });
    }
  }
}
