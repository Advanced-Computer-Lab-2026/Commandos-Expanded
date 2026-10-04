import * as NotificationService from '../services/notification.service.js';

export const getNotifications = async (req, res) => {
  try {
    const notifications = await NotificationService.getNotificationsForUser(req.user.id);
    res.status(200).json(notifications);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

export const markNotificationRead = async (req, res) => {
  try {
    const { id } = req.params;
    await NotificationService.markAsRead(id);
    res.status(200).json({ message: 'Notification marked as read' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

export const markAllRead = async (req, res) => {
  try {
    await NotificationService.markAllAsRead(req.user.id);
    res.status(200).json({ message: 'All notifications marked as read' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
