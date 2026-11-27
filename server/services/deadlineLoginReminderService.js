import nodemailer from 'nodemailer';
import { randomUUID } from 'node:crypto';
import { runDeadlineReminders } from './notificationJobsService.js';
import { isEmailRecipientAllowed, suppressedEmailDelivery } from '../utils/emailRecipientPolicy.js';

export async function sendDeadlineReminderEmail(recipient, reminders) {
  if (!isEmailRecipientAllowed(recipient.email)) return suppressedEmailDelivery();
  const { SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM } = process.env;
  const port = Number(process.env.SMTP_PORT || 587);
  if (!SMTP_HOST?.trim() || !SMTP_USER?.trim() || !SMTP_PASS || !MAIL_FROM?.trim()
    || /[\r\n]/.test(MAIL_FROM) || !Number.isInteger(port) || port < 1 || port > 65535 || port === 25) {
    throw new Error('Deadline reminder email is not configured');
  }
  if (!/^[a-z\d._%+-]+@guc\.edu\.eg$/i.test(recipient.email)) throw new Error('Invalid staff email');
  const transport = nodemailer.createTransport({ host: SMTP_HOST.trim(), port, secure: port === 465, requireTLS: port !== 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 });
  try {
    const result = await transport.sendMail({ from: MAIL_FROM, to: recipient.email,
      subject: 'GUC advising — open schedule deadline reminders',
      text: `Dear ${recipient.fullName},\n\n${reminders.map(reminder => reminder.message).join('\n\n')}\n\nPlease log in to review and complete the open schedules.\n\nGUC Advising System`,
    });
    if (result.rejected?.length || !result.accepted?.length) throw new Error('Deadline reminder email was not accepted');
  } finally { transport.close(); }
}

export async function sendDeadlineRemindersOnLogin(user, { now = new Date(), sendEmail = sendDeadlineReminderEmail } = {}) {
  if (!user.isActive || !['Advisor', 'Coordinator'].includes(user.role)
    || (user.role === 'Advisor' && user.isAdvisingActive === false)) return;
  try {
    // Each successful login gets fresh reminders, scoped to this recipient.
    // Scheduled 7-day/1-day reminders retain their existing deduplication keys.
    const reminders = await runDeadlineReminders(now, { recipient: user, loginId: randomUUID() });
    if (reminders.length && isEmailRecipientAllowed(user.email)) await sendEmail(user, reminders);
  } catch {
    // In-app reminders survive SMTP errors; the next login can retry email.
    // Delivery failures must not prevent a valid account from logging in.
    console.warn('Login deadline reminder could not be delivered; check reminder and SMTP configuration.');
  }
}
