import * as service from '../services/notification.service.js';
import asyncHandler from '../utils/asyncHandler.js';

export const getNotifications = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await service.getNotificationsForUser(req.user._id, req.query));
});
export const markNotificationRead = asyncHandler(async (req, res) => {
  await service.markAsRead(req.params.id, req.user._id);
  res.json({ message: 'Notification marked as read' });
});
export const markAllRead = asyncHandler(async (req, res) => {
  await service.markAllAsRead(req.user._id);
  res.json({ message: 'All notifications marked as read' });
});
