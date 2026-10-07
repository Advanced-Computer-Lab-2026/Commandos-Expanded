import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { getNotifications, markAsRead, markAllRead } from '../../api/notificationApi';
import './NotificationBell.css';

export default function NotificationBell() {
  const [data, setData] = useState({ items: [], unreadCount: 0, page: 1, total: 0 });
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const container = useRef(null);
  const generation = useRef(0);
  const navigate = useNavigate();
  const refresh = useCallback(async (page = 1) => {
    const request = ++generation.current;
    setLoading(true);
    try {
      const result = await getNotifications(page);
      if (request !== generation.current) return;
      setData(result);
      setError('');
    } catch (err) {
      if (request === generation.current) setError(err.response?.data?.message || 'Unable to load notifications.');
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }, []);
  const cancelRequests = useCallback(() => { generation.current++; }, []);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) refresh(); });
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, 60000);
    const outside = event => { if (!container.current?.contains(event.target)) setIsOpen(false); };
    const escape = event => { if (event.key === 'Escape') setIsOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      active = false;
      cancelRequests();
      clearInterval(timer);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [refresh, cancelRequests]);

  async function read(notification, openLink = true) {
    if (busy) return;
    setBusy(true);
    try {
      if (notification) await markAsRead(notification._id); else await markAllRead();
      await refresh(data.page);
      // Only allow navigation to local application routes.
      if (openLink && notification?.actionLink?.startsWith('/') && !notification.actionLink.startsWith('//')
        && !notification.actionLink.includes('\\')) {
        setIsOpen(false);
        navigate(notification.actionLink);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to mark notifications as read.');
    } finally { setBusy(false); }
  }
  return <div className="notification-bell" ref={container}>
    <button className="notification-toggle" aria-label="Notifications" aria-expanded={isOpen}
      onClick={() => { setIsOpen(!isOpen); if (!isOpen) refresh(); }}>
      <Bell size={20} />{data.unreadCount > 0 && <span className="notification-count">{data.unreadCount}</span>}
    </button>
    {isOpen && <section className="notification-panel" aria-label="Notification list">
      <div className="notification-heading"><strong>Notifications</strong>
        <button disabled={loading || busy} onClick={() => refresh(data.page)}>Refresh</button>
        <button disabled={busy || loading || data.unreadCount === 0} onClick={() => read(null)}>Mark all read</button>
      </div>
      {error && <p role="alert">{error} <button disabled={loading} onClick={() => refresh(data.page)}>Retry</button></p>}
      {loading && <p role="status">Loading notifications…</p>}
      {!loading && !error && !data.items.length && <p>No notifications yet.</p>}
      <div className="notification-items">{data.items.map(item => <div key={item._id} className="notification-entry"><button disabled={busy || loading}
        className={`notification-item ${item.isRead ? '' : 'notification-unread'}`} onClick={() => read(item)}>
        <strong>{item.title}</strong><span>{item.message}</span><small>{new Date(item.createdAt).toLocaleString()}</small>
      </button><button className="notification-mark-read" disabled={busy || loading || item.isRead} onClick={() => read(item, false)}>Mark as read</button></div>)}</div>
      {data.total > 20 && <div className="notification-heading">
        <button disabled={loading || data.page === 1} onClick={() => refresh(data.page - 1)}>Previous</button>
        <span>Page {data.page}</span><button disabled={loading || data.page * 20 >= data.total} onClick={() => refresh(data.page + 1)}>Next</button>
      </div>}
    </section>}
  </div>;
}
