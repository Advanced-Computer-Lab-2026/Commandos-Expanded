import Notification from '../models/Notification.js'; 
import { ApiError } from '../utils/ApiError.js';

export async function getNotifications(objectId){
    try{
        const notifications = await Notification.find({ recipient: objectId }).sort({ createdAt: -1 });
        return notifications;
    } catch (error) {
        throw new ApiError(500, "Error fetching notifications");
    }
}

export async function markNotificationAsRead(notificationId){
    try{
        const updatedNotification = await Notification.findByIdAndUpdate(
            notificationId,
            { isRead: true },
            { new: true }
        );
        return updatedNotification;
    } catch (error) {
        throw new ApiError(500, "Error marking notification as read");
    }
}