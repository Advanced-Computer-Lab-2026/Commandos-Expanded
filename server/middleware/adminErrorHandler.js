import { ApiError } from '../utils/ApiError.js';
export function adminErrorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof ApiError) return res.status(error.status).json({ message: error.message, details: error.details });
  if (error.code === 11000) return res.status(409).json({ message: 'A record with that name or code already exists.' });
  if (error.name === 'ValidationError') return res.status(400).json({ message: 'Please correct the invalid fields.', details: Object.values(error.errors).map(e => e.path + ': ' + e.kind) });
  if (error.name === 'CastError' || error.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid request data.' });
  if (error.name === 'VersionError') return res.status(409).json({ message: 'This record changed. Reload it before saving.' });
  if (/Mongo|MongooseServerSelection/.test(error.name)) return res.status(503).json({ message: 'Database unavailable. Please try again.' });
  console.error('Admin request failed:', error.name);
  return res.status(500).json({ message: 'Unable to complete the request. Please try again.' });
}
