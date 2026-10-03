export async function getNotifications(req, res) {
  const { userId } = req.params;
  const notifications = await service.getNotifications(userId);
  res.status(200).json(notifications);
}
export async function markNotificationAsRead(req, res) {
  const { notificationId } = req.params;
  const updatedNotification = await service.markNotificationAsRead(notificationId);
  res.status(200).json("Notification marked as read.");
  res.status(200).json(updatedNotification);
}