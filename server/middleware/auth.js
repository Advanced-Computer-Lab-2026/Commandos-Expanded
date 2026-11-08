import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { hasAccountAccess, sessionUser } from '../utils/authIdentity.js';

// Add this helper to safely extract user ID from JWT payload
function getUserIdFromPayload(payload) {
  return payload.sub || payload.id || payload._id || payload.userId;
}

export const auth = asyncHandler(async (req, res, next) => {
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) throw new ApiError(401, 'Please sign in to continue.');

  if (!process.env.JWT_SECRET) throw new ApiError(503, 'Authentication is not configured.');

  let payload;
  try { payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] }); }
  catch { throw new ApiError(401, 'Your session has expired. Please sign in again.'); }

  const id = getUserIdFromPayload(payload);
  if (!id || typeof id !== 'string') throw new ApiError(401, 'Invalid session.');

  // Validate ID is a valid MongoDB ObjectId (24 hex chars)
  if (!/^[a-f\d]{24}$/i.test(id)) throw new ApiError(401, 'Invalid session.');

  const user = await User.findById(id).select('_id fullName email role isActive isAdvisingActive +sessionVersion');
  if (!user) throw new ApiError(401, 'Invalid session.');

  if (!hasAccountAccess(user)) throw new ApiError(401, 'This account is unavailable.');

  const tokenVersion = payload.sessionVersion ?? 0;
  const userSessionVersion = user.sessionVersion ?? 0;
  
  if (!Number.isSafeInteger(tokenVersion) || tokenVersion < 0 || tokenVersion !== userSessionVersion) {
    throw new ApiError(401, 'Your session was revoked. Please sign in again.');
  }

  req.user = user;
  next();
});
export { auth as verifyToken };
