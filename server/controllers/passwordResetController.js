import { normalizeResetEmail, issueResetCode, completePasswordReset } from '../services/passwordResetService.js';
import { passwordResetConfiguration } from '../services/passwordResetEmailService.js';
import { createResetLimiter } from '../middleware/passwordResetLimits.js';

const consumeEmail = createResetLimiter({ limit: 3 });
export async function requestPasswordReset(req, res) {
  const email = normalizeResetEmail(req.body?.email);
  const configuration = passwordResetConfiguration();
  if (!consumeEmail(email)) await issueResetCode(email, configuration);
  return res.status(202).json({
    message: 'If an active account matches this email, a reset code will be sent. Check your inbox and spam folder.',
    resendAfterSeconds: 60,
  });
}

export async function confirmPasswordReset(req, res) {
  const email = normalizeResetEmail(req.body?.email);
  await completePasswordReset(email, req.body?.otp, req.body?.newPassword, req.body?.confirmPassword);
  return res.json({ message: 'Password reset successfully. Sign in with your new password.' });
}
