import nodemailer from 'nodemailer';
import { ApiError } from '../utils/ApiError.js';
import { isEmailRecipientAllowed, suppressedEmailDelivery } from '../utils/emailRecipientPolicy.js';

// Separate from advisor mail: password reset must never use a console transport.
export function passwordResetConfiguration() {
  const { SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM, RESET_OTP_SECRET } = process.env;
  const port = Number(process.env.SMTP_PORT || 587);
  if (!SMTP_HOST?.trim() || !SMTP_USER?.trim() || !SMTP_PASS || !MAIL_FROM?.trim()
    || /[\r\n]/.test(MAIL_FROM) || !RESET_OTP_SECRET || Buffer.byteLength(RESET_OTP_SECRET) < 32
    || !Number.isInteger(port) || port < 1 || port > 65535 || port === 25) {
    throw new ApiError(503, 'Password reset email is not configured. Please contact the administrator.');
  }
  return {
    secret: RESET_OTP_SECRET,
    from: MAIL_FROM,
    transport: {
      host: SMTP_HOST.trim(), port, secure: port === 465, requireTLS: port !== 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 10000,
    },
  };
}

export async function sendPasswordResetEmail(email, code, configuration) {
  if (!isEmailRecipientAllowed(email)) return suppressedEmailDelivery();
  const transporter = nodemailer.createTransport(configuration.transport);
  try {
    const result = await transporter.sendMail({
      from: configuration.from, to: email,
      subject: 'GUC Advising System — password reset code',
      text: `Your password reset code is ${code}.\n\nIt expires in 10 minutes and can only be used once. If you did not request this, ignore this email. Do not share this code.`,
    });
    if (result.rejected?.length) throw new Error('Reset email rejected');
  } finally {
    transporter.close();
  }
}
