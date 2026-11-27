import { test, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import { allowedEmailRecipients, isEmailRecipientAllowed } from '../utils/emailRecipientPolicy.js';
import { sendAdvisorAddedEmail, sendAdvisorRemovedEmail } from '../services/emailService.js';
import { sendPasswordResetEmail, passwordResetConfiguration } from '../services/passwordResetEmailService.js';
import { sendProbationWarningEmail, sendProbationWarningOnLogin } from '../services/probationEmailService.js';
import { sendDeadlineReminderEmail } from '../services/deadlineLoginReminderService.js';

const keys = ['EMAIL_RECIPIENT_ALLOWLIST', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM', 'RESET_OTP_SECRET'];
const original = Object.fromEntries(keys.map(key => [key, process.env[key]]));
afterEach(() => { mock.restoreAll(); for (const key of keys) {
  if (original[key] === undefined) delete process.env[key]; else process.env[key] = original[key];
} });

test('email policy fails closed and allows exact addresses only', () => {
  delete process.env.EMAIL_RECIPIENT_ALLOWLIST;
  assert.equal(isEmailRecipientAllowed('hadwa@guc.edu.eg'), false);
  process.env.EMAIL_RECIPIENT_ALLOWLIST = ' Hadwa@guc.edu.eg,amr@student.guc.edu.eg;HADWA@guc.edu.eg\nyoussef@student.guc.edu.eg,nada@guc.edu.eg,*';
  assert.equal(allowedEmailRecipients().length, 4);
  assert.equal(isEmailRecipientAllowed(' HADWA@guc.edu.eg '), true);
  for (const email of ['other@guc.edu.eg', 'fake.hadwa@guc.edu.eg', 'hadwa@guc.edu.eg.evil.test', 'hadwa@guc.edu.eg,other@guc.edu.eg']) {
    assert.equal(isEmailRecipientAllowed(email), false);
  }
});

test('every email path skips excluded recipients before opening an SMTP transport', async () => {
  process.env.EMAIL_RECIPIENT_ALLOWLIST = 'hadwa@guc.edu.eg';
  mock.method(nodemailer, 'createTransport', () => assert.fail('A blocked recipient must never open SMTP'));
  const user = { email: 'excluded@student.guc.edu.eg', fullName: 'Excluded', isActive: true, role: 'Advising Student',
    probationEmailOnLogin: true, consecutiveProbationCount: 2, academicStanding: 'Probation' };
  for (const result of await Promise.all([
    sendAdvisorAddedEmail(user), sendAdvisorRemovedEmail(user), sendPasswordResetEmail(user.email, 'test-only', {}),
    sendProbationWarningEmail(user), sendDeadlineReminderEmail(user, [{ message: 'Test reminder' }]),
  ])) assert.equal(result.skipped, true);
  await sendProbationWarningOnLogin(user);
});

test('enabled recipients continue through the existing send paths', async () => {
  process.env.EMAIL_RECIPIENT_ALLOWLIST = 'hadwa@guc.edu.eg,youssef@student.guc.edu.eg';
  Object.assign(process.env, { SMTP_HOST: 'smtp.example.test', SMTP_PORT: '465', SMTP_USER: 'test-user', SMTP_PASS: 'test-password',
    MAIL_FROM: 'test@guc.edu.eg', RESET_OTP_SECRET: 'test-reset-secret-with-more-than-32-bytes' });
  const sent = [];
  mock.method(nodemailer, 'createTransport', () => ({ sendMail: async mail => { sent.push(mail.to); return { accepted: [mail.to], rejected: [] }; }, close() {} }));
  const staff = { email: 'hadwa@guc.edu.eg', fullName: 'Hadwa' }, student = { email: 'youssef@student.guc.edu.eg', fullName: 'Youssef' };
  await sendAdvisorAddedEmail(staff); await sendAdvisorRemovedEmail(staff);
  await sendPasswordResetEmail(student.email, 'test-only', passwordResetConfiguration());
  await sendProbationWarningEmail(student); await sendDeadlineReminderEmail(staff, [{ message: 'Test reminder' }]);
  assert.equal(sent.length, 5);
  assert(sent.every(isEmailRecipientAllowed));
});
