import { ApiError } from '../utils/ApiError.js';

/* Restricts a route to the given roles: role('Coordinator', 'Administrator'). */
export const role = (...allowed) => (req, res, next) => {
  if (!req.user) return next(new ApiError(401, 'Authentication required'));
  if (!allowed.includes(req.user.role)) {
    console.log(`[PERMISSION DENIED] User: ${req.user.email} (Role: ${req.user.role}) tried to access ${req.originalUrl}. Required roles: [${allowed.join(', ')}]`);
    return next(new ApiError(403, 'You do not have access to this resource'));
  }
  next();
};
