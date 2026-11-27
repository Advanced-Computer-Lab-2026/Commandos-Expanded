import { getTransporter } from '../config/mailer.js';
import { isEmailRecipientAllowed, suppressedEmailDelivery } from '../utils/emailRecipientPolicy.js';

const FROM = () => process.env.MAIL_FROM || 'GUC Advising System <no-reply@guc.edu.eg>';

async function sendMail({ to, subject, text }) {
  if (!isEmailRecipientAllowed(to)) return suppressedEmailDelivery();
  const info = await getTransporter().sendMail({ from: FROM(), to, subject, text });
  if (!process.env.SMTP_USER) console.log(`[emailService] SMTP not configured, email logged only:\n${info.message}`);
  return info;
}

/* Req 13 — advisor is told when they are added to the advising system. */
export const sendAdvisorAddedEmail = ({ email, fullName }) =>
  sendMail({
    to: email,
    subject: 'You have been added to the GUC Advising System',
    text: `Dear ${fullName},\n\nYou have been added as an advisor in the GUC Advising System. You can now log in with your GUC email to manage your advising students.\n\nRegards,\nGUC Advising System`,
  });

/* Req 13 — advisor is told when they are removed from the advising system. */
export const sendAdvisorRemovedEmail = ({ email, fullName }) =>
  sendMail({
    to: email,
    subject: 'You have been removed from the GUC Advising System',
    text: `Dear ${fullName},\n\nYou have been removed as an advisor from the GUC Advising System. Your students have been unassigned and your previous actions remain in the schedule activity history.\n\nRegards,\nGUC Advising System`,
  });
