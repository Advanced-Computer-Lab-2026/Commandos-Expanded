import nodemailer from 'nodemailer';
import { isEmailRecipientAllowed, suppressedEmailDelivery } from '../utils/emailRecipientPolicy.js';

export async function sendProbationWarningOnLogin(student) {
  if (!isEmailRecipientAllowed(student.email) || !student.probationEmailOnLogin || student.role !== 'Advising Student' || !student.isActive
    || !(student.consecutiveProbationCount >= 2) || !(student.gpa >= 3.7 || student.academicStanding === 'Probation')) return;
  try {
    await sendProbationWarningEmail(student);
  } catch {
    // SMTP failures must not lock a test student out of their account.
    console.warn('Login probation warning could not be delivered; check SMTP configuration and delivery logs.');
  }
}

export async function sendProbationWarningEmail(student) {
  if (!isEmailRecipientAllowed(student.email)) return suppressedEmailDelivery();
  const { SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM } = process.env;
  const port = Number(process.env.SMTP_PORT || 587);
  if (!SMTP_HOST?.trim() || !SMTP_USER?.trim() || !SMTP_PASS || !MAIL_FROM?.trim()
    || /[\r\n]/.test(MAIL_FROM) || !Number.isInteger(port) || port < 1 || port > 65535 || port === 25) {
    throw new Error('Probation email is not configured');
  }
  if (!/^[a-z\d._%+-]+@student\.guc\.edu\.eg$/i.test(student.email)) throw new Error('Invalid student email');
  const transport = nodemailer.createTransport({ host: SMTP_HOST.trim(), port, secure: port === 465, requireTLS: port !== 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 });
  try {
    const result = await transport.sendMail({ from: MAIL_FROM, to: student.email,
      subject: 'GUC advising — two consecutive semesters on probation',
      text: `Dear ${student.fullName},\n\nYou have remained on academic probation for two consecutive semesters. If you do not leave probation in the following semester, you may be exposed to termination from the university. Please contact your academic advisor for guidance.\n\nGUC Advising System`,
    });
    if (result.rejected?.length || !result.accepted?.length) throw new Error('Probation email was not accepted');
  } finally { transport.close(); }
}
