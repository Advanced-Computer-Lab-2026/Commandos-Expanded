import { ApiError } from '../utils/ApiError.js';
export const role = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) throw new ApiError(403, 'Administrator access is required.');
  next();
};
