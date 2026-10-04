import React, { useState, useEffect } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { getNotifications, markAsRead, markAllRead } from '../../api/notificationApi';

const NotificationBell = () => {
  const [notifications, setNotifications] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const fetchNotifications = async () => {
    try {
      const data = await getNotifications();
      setNotifications(data);
    } catch (err) {
      console.error("Failed to fetch notifications", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, []);

  const handleMarkRead = async (id) => {
    try {
      await markAsRead(id);
      setNotifications(prev => prev.map(n => n._id === id ? { ...n, isRead: true } : n));
    } catch (err) {
      console.error("Failed to mark read", err);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllRead();
      setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
    } catch (err) {
      console.error("Failed to mark all read", err);
    }
  };

  const unreadCount = notifications.filter(n => !n.isRead).length;

  return (
    <div className="relative" style={{ display: 'inline-block' }}>
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="p-2 rounded-full hover:bg-gray-100 relative"
        style={{ background: 'none', border: 'none', cursor: 'pointer' }}
      >
        <Bell size={20} />
        {unreadCount > 0 && (
          <span className="absolute top-0 right-0 bg-red-500 text-white text-[10px] rounded-full w-4 h-4 flex items-center justify-center font-bold">
            {unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 bg-white rounded-lg shadow-xl border border-gray-200 z-50 overflow-hidden">
          <div className="p-3 bg-gray-50 border-b border-gray-200 flex justify-between items-center">
            <span className="font-bold text-sm">Notifications</span>
            {unreadCount > 0 && (
              <button 
                onClick={handleMarkAllRead} 
                className="text-xs text-blue-600 hover:underline flex items-center gap-1"
              >
                <CheckCheck size={12} /> Mark all as read
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="p-4 text-center text-gray-500 text-sm">No notifications yet</div>
            ) : (
              notifications.map(n => (
                <div 
                  key={n._id} 
                  className={`p-3 border-b border-gray-100 flex justify-between items-start hover:bg-gray-50 cursor-pointer ${n.isRead ? 'opacity-60' : 'bg-blue-50/30'}`}
                  onClick={() => handleMarkRead(n._id)}
                >
                  <div className="flex-1 pr-2">
                    <div className="font-semibold text-xs text-gray-800">{n.title}</div>
                    <div className="text-xs text-gray-600 mt-1 leading-relaxed">{n.message}</div>
                    <div className="text-[10px] text-gray-400 mt-1">{new Date(n.createdAt).toLocaleDateString()}</div>
                  </div>
                  {!n.isRead && <div className="w-2 h-2 bg-blue-500 rounded-full shrink-0 mt-1" />}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationBell;
