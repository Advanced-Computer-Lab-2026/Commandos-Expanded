import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
export async function login(req, res) {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password || password.length > 1024) throw new ApiError(400, 'Email and password are required.');
  if (!process.env.JWT_SECRET) throw new ApiError(503, 'Authentication is not configured.');
  const user = await User.findOne({ email: email.trim().toLowerCase() });
  if (!user?.isActive || !(await bcrypt.compare(password, user.password))) throw new ApiError(401, 'Invalid email or password.');
  const token = jwt.sign({}, process.env.JWT_SECRET, { subject: String(user._id), expiresIn: '8h', algorithm: 'HS256' });
  res.json({ token, user: { _id: user._id, fullName: user.fullName, email: user.email, role: user.role } });
}
export function me(req, res) { res.json({ user: req.user }); }
