import Notification from '../models/Notification.js';

export const getNotificationsForUser = async (userId) => {
  return await Notification.find({ recipientId: userId }).sort({ createdAt: -1 });
};

export const markAsRead = async (notificationId) => {
  return await Notification.findByIdAndUpdate(notificationId, { isRead: true }, { new: true });
};

export const markAllAsRead = async (userId) => {
  return await Notification.updateMany({ recipientId: userId, isRead: false }, { isRead: true });
};
