import { useEffect, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import client from '../../api/axiosClient';

export default function ScheduleCalendarActions() {
  const [connection, setConnection] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const oauthWindow = useRef(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function load() {
      try {
        const { data } = await client.get('/calendar', { signal: controller.signal });
        if (active) { setConnection(data); setError(''); }
      } catch (failure) {
        if (active) setError(failure.response?.data?.message || 'Unable to load Google Calendar connection.');
      }
    }
    void load();
    const timer = setInterval(() => { if (!document.hidden) void load(); }, 10000);
    return () => { active = false; controller.abort(); clearInterval(timer); oauthWindow.current?.close(); };
  }, []);

  async function act(action) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      if (action === 'connect') {
        const popup = window.open('about:blank', 'guc-google-calendar', 'popup,width=560,height=720');
        if (!popup) throw new Error('Allow popups for this site to connect Google Calendar.');
        oauthWindow.current = popup;
        const { data } = await client.post('/calendar/google/connect');
        popup.location.replace(data.url);
        await new Promise(resolve => {
          const timer = setInterval(() => {
            if (popup.closed) { clearInterval(timer); resolve(); return; }
            try {
              if (popup.location.origin === window.location.origin && popup.location.pathname === '/student/schedule' && popup.location.search.includes('connected=1')) {
                popup.close(); clearInterval(timer); resolve();
              }
            } catch { /* Google consent is cross-origin until the callback returns. */ }
          }, 500);
        });
        oauthWindow.current = null;
        const status = await client.get('/calendar');
        setConnection(status.data);
        setNotice(status.data.connected ? 'Google Calendar connected. Your processed schedule will sync automatically.' : 'Google Calendar connection was not completed. You can try again.');
        return;
      }
      if (action === 'sync') {
        await client.post('/calendar/sync');
        setNotice('Synchronization queued for your latest processed schedule.');
      } else {
        await client.delete('/calendar');
        setNotice('Disconnected. Existing events remain in Google Calendar.');
      }
      const { data } = await client.get('/calendar');
      setConnection(data);
    } catch (failure) {
      oauthWindow.current?.close(); oauthWindow.current = null;
      setError(failure.response?.data?.message || failure.message || 'Calendar request failed. Try again.');
    } finally { setBusy(false); }
  }

  const reconnect = connection?.status === 'Reconnect Required';
  return <>
    {(!connection?.connected || reconnect) && <button type="button" className="secondary" disabled={busy || connection?.configured === false} onClick={() => act('connect')}><CalendarDays size={16} aria-hidden="true" />{busy ? 'Connecting…' : reconnect ? 'Reconnect Google Calendar' : 'Connect to Google Calendar'}</button>}
    {connection?.connected && <>
      <button type="button" className="secondary" disabled={busy || !connection.configured || reconnect} onClick={() => act('sync')}>Sync Google Calendar</button>
      <button type="button" className="secondary" disabled={busy} onClick={() => act('disconnect')}>Disconnect Google Calendar</button>
    </>}
    {connection?.configured === false && <p className="schedule-calendar-feedback" role="note">Google Calendar connections have not been configured yet. Please contact the administrator.</p>}
    {error && <p className="form-error schedule-calendar-feedback" role="alert">{error}</p>}
    {notice && <p className="schedule-calendar-feedback" role="status">{notice}</p>}
    {connection?.message && <p className="schedule-calendar-feedback" role="status">{connection.message}</p>}
  </>;
}
