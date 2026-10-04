import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { bodyFields, enumeration, objectId, pagination, searchText } from '../utils/adminValidation.js';

const ROLES = ['Normal Student', 'Advising Student', 'Advisor', 'Coordinator', 'Administrator'];
const PUBLIC_FIELDS = '_id fullName email studentId role isActive updatedAt';

export function accountSummary(user) {
  return { _id: user._id, fullName: user.fullName, email: user.email,
    studentId: user.studentId, role: user.role, isActive: user.isActive, updatedAt: user.updatedAt };
}

export async function listUserAccounts(query) {
  const { page, limit } = pagination(query);
  const filter = {};
  if (query.role) filter.role = enumeration(query.role, ROLES, 'role');
  if (query.accountStatus) filter.isActive = enumeration(query.accountStatus, ['Active', 'Inactive'], 'account status') === 'Active';
  const search = searchText(query.search);
  if (search) filter.$or = ['fullName', 'email', 'studentId'].map(field => ({ [field]: { $regex: search, $options: 'i' } }));
  const [items, total] = await Promise.all([
    User.find(filter).select(PUBLIC_FIELDS).sort({ fullName: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    User.countDocuments(filter),
  ]);
  return { items: items.map(accountSummary), total, page, limit };
}

export async function changeAccountStatus(id, input, actorId) {
  const accountId = objectId(id);
  const body = bodyFields(input, ['isActive', 'updatedAt']);
  if (typeof body.isActive !== 'boolean') throw new ApiError(400, 'Account status must be a boolean.');
  if (typeof body.updatedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(body.updatedAt)
    || !Number.isFinite(Date.parse(body.updatedAt)) || new Date(body.updatedAt).toISOString() !== body.updatedAt) {
    throw new ApiError(400, 'The account last-update timestamp is required. Reload the account and try again.');
  }
  if (!body.isActive && String(accountId) === String(actorId)) throw new ApiError(400, 'You cannot deactivate your own account.');
  const user = await User.findById(accountId).select(PUBLIC_FIELDS);
  if (!user) throw new ApiError(404, 'User account not found.');
  if (user.updatedAt.toISOString() !== body.updatedAt) throw new ApiError(409, 'This account changed. Reload it before saving.');
  if (user.isActive === body.isActive) return accountSummary(user);

  const update = { $set: { isActive: body.isActive } };
  if (!body.isActive) {
    update.$inc = { sessionVersion: 1 };
    update.$unset = { resetPasswordOTP: 1, resetPasswordExpires: 1, resetPasswordChallenge: 1, resetPasswordAttempts: 1 };
  }
  const updated = await User.findOneAndUpdate(
    { _id: accountId, updatedAt: user.updatedAt, isActive: user.isActive }, update,
    { returnDocument: 'after', runValidators: true },
  ).select(PUBLIC_FIELDS);
  if (!updated) throw new ApiError(409, 'This account changed. Reload it before saving.');
  return accountSummary(updated);
}
