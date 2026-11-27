import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { hasValidLoginIdentity } from '../utils/authIdentity.js';
import { passwordResetConfiguration, sendPasswordResetEmail } from './passwordResetEmailService.js';
import { isEmailRecipientAllowed } from '../utils/emailRecipientPolicy.js';

export const RESET_EXPIRY_MS = 10 * 60 * 1000;
const configuredCooldown = Number(process.env.RESET_COOLDOWN_SECONDS ?? 60);
export const RESET_COOLDOWN_MS = (process.env.NODE_ENV !== 'production' && Number.isFinite(configuredCooldown) && configuredCooldown >= 0 ? configuredCooldown : 60) * 1000;
const MAX_ATTEMPTS = 5;
const PRIVATE_FIELDS = '+resetPasswordOTP +resetPasswordExpires +resetPasswordChallenge +resetPasswordAttempts +resetPasswordLastSentAt';
const INVALID_CODE = 'Invalid or expired reset code. Request a new code if needed.';
const challengeFields = ['resetPasswordOTP', 'resetPasswordExpires', 'resetPasswordChallenge', 'resetPasswordAttempts'];
const clearChallenge = Object.fromEntries(challengeFields.map(field => [field, 1]));

export function normalizeResetEmail(value) {
  if (typeof value !== 'string' || value.length > 254) throw new ApiError(400, 'Enter a valid GUC email address.');
  const email = value.trim().toLowerCase();
  if (!/^[a-z0-9._%+-]+@(student\.)?guc\.edu\.eg$/.test(email)) throw new ApiError(400, 'Enter a valid GUC email address.');
  return email;
}

export function validateResetPassword(password, confirmation) {
  if (typeof password !== 'string' || Array.from(password).length < 12 || Buffer.byteLength(password) > 72) {
    throw new ApiError(400, 'Use a password with at least 12 characters and at most 72 UTF-8 bytes.');
  }
  if (password !== confirmation) throw new ApiError(400, 'Passwords do not match.');
}

function digest(secret, userId, challenge, code) {
  return createHmac('sha256', secret).update(`${userId}:${challenge}:${code}`).digest('hex');
}

export async function issueResetCode(email, configuration = passwordResetConfiguration()) {
  if (!isEmailRecipientAllowed(email)) return;
  const user = await User.findOne({ email, isActive: true }).select(PRIVATE_FIELDS);
  if (!user || !hasValidLoginIdentity(user)) return;
  const now = new Date();
  const challenge = randomUUID();
  let code;
  do { code = String(randomInt(0, 1000000)).padStart(6, '0'); }
  while (user.resetPasswordChallenge && user.resetPasswordOTP === digest(configuration.secret, user._id, user.resetPasswordChallenge, code));
  // The cooldown reservation is atomic, including requests arriving together.
  const reserved = await User.updateOne({
    _id: user._id, email, isActive: true, role: user.role,
    $or: [{ resetPasswordLastSentAt: { $exists: false } },
      { resetPasswordLastSentAt: null },
      { resetPasswordLastSentAt: { $lte: new Date(now.getTime() - RESET_COOLDOWN_MS) } }],
  }, { $set: {
    resetPasswordOTP: digest(configuration.secret, user._id, challenge, code),
    resetPasswordChallenge: challenge, resetPasswordAttempts: 0,
    resetPasswordExpires: new Date(now.getTime() + RESET_EXPIRY_MS), resetPasswordLastSentAt: now,
  } });
  if (!reserved.modifiedCount) return;
  try {
    await sendPasswordResetEmail(email, code, configuration);
  } catch {
    // A failed send must not clear a newer challenge or expose account existence.
    await User.updateOne({ _id: user._id, resetPasswordChallenge: challenge }, { $unset: clearChallenge });
    console.error('Password reset email delivery failed.');
  }
}

export async function completePasswordReset(email, code, password, confirmation) {
  validateResetPassword(password, confirmation);
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) throw new ApiError(400, INVALID_CODE);
  const { secret } = passwordResetConfiguration();
  const user = await User.findOne({ email, isActive: true }).select(PRIVATE_FIELDS);
  const now = new Date();
  if (!user || !hasValidLoginIdentity(user) || !user.resetPasswordChallenge
    || !/^[a-f0-9]{64}$/.test(user.resetPasswordOTP || '')
    || !user.resetPasswordExpires || user.resetPasswordExpires <= now
    || (user.resetPasswordAttempts ?? 0) >= MAX_ATTEMPTS) throw new ApiError(400, INVALID_CODE);

  const filter = {
    _id: user._id, email, isActive: true, role: user.role,
    resetPasswordChallenge: user.resetPasswordChallenge,
    resetPasswordOTP: user.resetPasswordOTP,
    resetPasswordExpires: { $gt: now }, resetPasswordAttempts: { $lt: MAX_ATTEMPTS },
  };
  const actual = Buffer.from(user.resetPasswordOTP, 'hex');
  const expected = Buffer.from(digest(secret, user._id, user.resetPasswordChallenge, code), 'hex');
  if (!timingSafeEqual(actual, expected)) {
    await User.updateOne(filter, { $inc: { resetPasswordAttempts: 1 } });
    throw new ApiError(400, INVALID_CODE);
  }
  const passwordHash = await bcrypt.hash(password, 12);
  // Recheck expiry after hashing, and consume the code in the same password write.
  filter.resetPasswordExpires = { $gt: new Date() };
  const updated = await User.updateOne(filter, {
    $set: { password: passwordHash }, $inc: { sessionVersion: 1 }, $unset: clearChallenge,
  });
  if (!updated.modifiedCount) throw new ApiError(400, INVALID_CODE);
}
