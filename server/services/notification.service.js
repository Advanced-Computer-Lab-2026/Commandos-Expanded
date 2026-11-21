import mongoose from 'mongoose';
import Notification from '../models/Notification.js';
import { ApiError } from '../utils/ApiError.js';

export async function getNotificationsForUser(userId, query = {}) {
  const page = Number(query.page ?? 1), limit = Number(query.limit ?? 20);
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new ApiError(400, 'Invalid notification pagination.');
  }
  if (query.unread !== undefined && !['true', 'false'].includes(String(query.unread))) {
    throw new ApiError(400, 'Invalid unread filter.');
  }
  const filter = { recipientId: userId, ...(String(query.unread) === 'true' ? { isRead: false } : {}) };
  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).select('title message category actionLink isRead createdAt').sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit).limit(limit).lean(),
    Notification.countDocuments(filter), Notification.countDocuments({ recipientId: userId, isRead: false }),
  ]);
  return { items, total, unreadCount, page, limit };
}

export async function markAsRead(notificationId, userId) {
  if (!mongoose.isValidObjectId(notificationId)) throw new ApiError(400, 'Invalid notification id.');
  const result = await Notification.findOneAndUpdate({ _id: notificationId, recipientId: userId }, { isRead: true }, { new: true });
  if (!result) throw new ApiError(404, 'Notification not found.');
  return result;
}

export async function markAllAsRead(userId) {
  return Notification.updateMany({ recipientId: userId, isRead: false }, { isRead: true });
}
