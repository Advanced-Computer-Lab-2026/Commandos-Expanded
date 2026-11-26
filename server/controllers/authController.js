import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { hasAccountAccess, hasValidLoginIdentity, sessionUser } from '../utils/authIdentity.js';
import { sendProbationWarningOnLogin } from '../services/probationEmailService.js';
import { sendDeadlineRemindersOnLogin } from '../services/deadlineLoginReminderService.js';
export async function login(req, res) {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password || email.length > 254 || password.length > 1024) throw new ApiError(400, 'Email and password are required.');
  if (!process.env.JWT_SECRET) throw new ApiError(503, 'Authentication is not configured.');
  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+sessionVersion +probationEmailOnLogin');
  if (!user || !(await bcrypt.compare(password, user.password))) throw new ApiError(401, 'Invalid email or password.');
  if (user.isActive && user.role === 'Advisor' && user.isAdvisingActive === false && hasValidLoginIdentity(user)) {
    throw new ApiError(403, 'Your advisor access has been removed. Contact a Coordinator to add you back to the advising roster.');
  }
  if (!hasAccountAccess(user)) throw new ApiError(401, 'Invalid email or password.');
  const token = jwt.sign({ sessionVersion: user.sessionVersion ?? 0 }, process.env.JWT_SECRET, { subject: String(user._id), expiresIn: '8h', algorithm: 'HS256' });
  await sendProbationWarningOnLogin(user);
  await sendDeadlineRemindersOnLogin(user);
  res.set('Cache-Control', 'no-store');
  res.json({ token, user: sessionUser(user) });
}
export function me(req, res) {
  res.set('Cache-Control', 'no-store');
  res.json({ user: sessionUser(req.user) });
}
