import { useCallback, useEffect, useId, useRef, useState } from 'react';
import PageNumbers from './PageNumbers';
import { useNavigate } from 'react-router-dom';
import { Bell, Check, CheckCheck, X } from 'lucide-react';
import { getNotifications, markAsRead, markAllRead } from '../../api/notificationApi';
import './NotificationBell.css';
import PortalState from '../layout/PortalState';
import RefreshButton from '../layout/RefreshButton';
import { useWorkspaceRefresh } from '../layout/useWorkspaceRefresh';
import { notificationSummary, notificationAction, notificationSections } from '../../utils/notificationPresentation';

export default function NotificationBell({ fullPage = false }) {
  const [data, setData] = useState({ items: [], unreadCount: 0, page: 1, total: 0 });
  const [unreadOnly, setUnreadOnly] = useState(false);
  const currentPage = useRef(1);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const container = useRef(null);
  const panelId = useId();
  const generation = useRef(0);
  const navigate = useNavigate();
  const instance = useId();
  const refresh = useCallback(async (page = currentPage.current, { background = false } = {}) => {
    currentPage.current = page;
    const request = ++generation.current;
    if (!background) setLoading(true);
    try {
      const result = await getNotifications(page, unreadOnly);
      if (request !== generation.current) return;
      if (result.total > 0 && (page - 1) * result.limit >= result.total) {
        currentPage.current = Math.ceil(result.total / result.limit);
        const lastPage = await getNotifications(currentPage.current, unreadOnly);
        if (request !== generation.current) return;
        setData(lastPage);
      } else {
        if (!result.total) currentPage.current = 1;
        setData({ ...result, page: result.total ? result.page : 1 });
      }
      setError('');
    } catch (err) {
      if (request === generation.current) setError(err.response?.data?.message || 'Unable to load notifications.');
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }, [unreadOnly]);
  const cancelRequests = useCallback(() => { generation.current++; }, []);
  useWorkspaceRefresh(() => refresh(currentPage.current));
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) refresh(); });
    const timer = setInterval(() => { if (!document.hidden) refresh(undefined, { background: true }); }, 60000);
    const sync = event => { if (event.detail !== instance) refresh(undefined, { background: true }); };
    window.addEventListener('notifications:changed', sync);
    const outside = event => { if (!container.current?.contains(event.target)) setIsOpen(false); };
    const escape = event => { if (event.key === 'Escape') {
      if (container.current?.contains(document.activeElement)) container.current.querySelector('.notification-toggle')?.focus();
      setIsOpen(false);
    } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      active = false;
      cancelRequests();
      clearInterval(timer);
      window.removeEventListener('notifications:changed', sync);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [refresh, cancelRequests, instance]);

  async function read(notification, openLink = true) {
    if (busy) return;
    setBusy(true);
    try {
      if (notification && !notification.isRead) await markAsRead(notification._id); else if (!notification) await markAllRead();
      await refresh(data.page);
      window.dispatchEvent(new CustomEvent('notifications:changed', { detail: instance }));
      // Only allow navigation to local application routes.
      if (openLink && notification?.actionLink?.startsWith('/') && !notification.actionLink.startsWith('//')
        && !notification.actionLink.includes('\\')) {
        setIsOpen(false);
        if (notification.category === 'Advising Chat') {
          const threadId = new URL(notification.actionLink, window.location.origin).searchParams.get('chat');
          if (threadId && !window.dispatchEvent(new CustomEvent('advising-chat:thread', { detail: threadId, cancelable: true }))) return;
        }
        // The shell scrolls to (and briefly highlights) the section the notification refers to.
        navigate(notification.actionLink, { state: { notificationTarget: notificationSections(notification) } });
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to mark notifications as read.');
    } finally { setBusy(false); }
  }
  return <div className={fullPage ? "notification-inbox" : "notification-bell"} ref={container}>
    {!fullPage && <button type="button" className="notification-toggle" aria-label="Notifications" aria-expanded={isOpen} aria-controls={panelId}
      onClick={() => { setIsOpen(!isOpen); if (!isOpen) refresh(); }}>
      <Bell size={19} />{data.unreadCount > 0 && <span className="notification-count">{data.unreadCount > 99 ? '99+' : data.unreadCount}</span>}
    </button>}
    {(fullPage || isOpen) && <section id={panelId} className="notification-panel" aria-label="Notification list" aria-busy={loading}>
      <div className="notification-heading"><div>{fullPage ? <h1>Notifications</h1> : <strong>Notifications</strong>}<small>{data.unreadCount} unread</small></div>
        {fullPage && <RefreshButton label="Refresh notifications" disabled={loading || busy} />}
        {!fullPage && <button type="button" className="notification-icon" aria-label="Close notifications" onClick={() => { setIsOpen(false); container.current?.querySelector('.notification-toggle')?.focus(); }}><X size={16} /></button>}
      </div>
      <div className="notification-tools"><div role="group" aria-label="Filter notifications" className="notification-filters">{[false, true].map(unread => <button key={String(unread)} type="button" aria-pressed={unreadOnly === unread} disabled={busy} onClick={() => { currentPage.current = 1; setUnreadOnly(unread); }}>{unread ? 'Unread' : 'All'}</button>)}</div>
        <button type="button" className="notification-mark-all" disabled={busy || loading || data.unreadCount === 0} onClick={() => read(null, false)}><CheckCheck size={14} aria-hidden="true" /> Mark all as read</button></div>
      {error && <PortalState tone="error" title="Notifications couldn’t be loaded" description={error} actionLabel="Try again" onAction={loading ? undefined : () => refresh(data.page)} />}
      {loading && <PortalState tone="loading" title="Checking for updates" />}
      {!loading && !error && !data.items.length && <PortalState title={unreadOnly ? 'You’re up to date' : 'No notifications yet'} description={unreadOnly ? 'There are no unread notifications. Choose All to see earlier updates.' : 'Schedule updates and decisions will appear here.'} />}
      {!loading && !error && <ol className="notification-items">{data.items.map(item => {
        const action = notificationAction(item);
        const content = <><div className="notification-title-line"><strong>{item.title}</strong><time dateTime={item.createdAt}>{new Intl.DateTimeFormat('en-GB', { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit', timeZone:'Africa/Cairo' }).format(new Date(item.createdAt))}</time></div>{notificationSummary(item) && <span>{notificationSummary(item)}</span>}{action && <span className="notification-destination">{action} →</span>}</>;
        return <li key={item._id} className={`notification-entry ${item.isRead ? '' : 'is-unread'}`}>
          {action ? <button type="button" disabled={busy} className="notification-item" onClick={() => read(item)}>{content}</button> : <div className="notification-item">{content}</div>}
          {!item.isRead && <button type="button" className="notification-mark-read" disabled={busy} onClick={() => read(item, false)} aria-label={`Mark ${item.title}${notificationSummary(item) ? ` for ${notificationSummary(item)}` : ''} as read`} title="Mark as read"><Check size={15}/></button>}
        </li>;
      })}</ol>}
      {!error && data.total > (data.limit || 20) && (fullPage
        ? <PageNumbers page={data.page} total={data.total} limit={data.limit || 20} noun="notifications" disabled={busy || loading} onPage={refresh} />
        : <div className="notification-heading">
        <button disabled={busy || loading || data.page === 1} onClick={() => refresh(data.page - 1)}>Previous</button>
        <span>Page {data.page}</span><button disabled={busy || loading || data.page * (data.limit || 20) >= data.total} onClick={() => refresh(data.page + 1)}>Next</button>
      </div>)}
      {!fullPage && <div className="notification-footer"><button type="button" onClick={() => { setIsOpen(false); navigate('/notifications'); }}>View all notifications →</button></div>}
    </section>}
  </div>;
}
