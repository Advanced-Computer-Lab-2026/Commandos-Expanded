import { formatDateTime } from '../../utils/presentation';
import { useEffect, useState } from 'react';
import RefreshButton from '../../components/layout/RefreshButton';
import client from '../../api/axiosClient';
import './calendarConnection.css';

export default function CalendarConnectionPage() {
  const [data,setData] = useState(null), [error,setError] = useState(''), [notice,setNotice] = useState(''), [busy,setBusy] = useState(false);
  async function load() {
    try { const response = await client.get('/calendar'); setData(response.data); setError(''); }
    catch (failure) { setError(failure.response?.data?.message || 'Unable to load calendar settings.'); }
  }
  useEffect(() => {
    let active = true;
    async function refresh() { try { const response = await client.get('/calendar'); if (active) { setData(response.data); setError(''); } }
      catch (failure) { if (active) setError(failure.response?.data?.message || 'Unable to load calendar settings.'); } }
    void refresh(); const timer = setInterval(() => { if (!document.hidden) void refresh(); },10000);
    return () => { active = false; clearInterval(timer); };
  },[]);
  async function act(action) {
    setBusy(true); setError(''); setNotice('');
    try {
      if (action === 'connect') { const response = await client.post('/calendar/google/connect'); window.location.assign(response.data.url); return; }
      if (action === 'sync') { await client.post('/calendar/sync'); setNotice('Synchronization queued. Your latest processed schedule will be synchronized automatically.'); }
      if (action === 'disconnect') { await client.delete('/calendar'); setNotice('Disconnected. Existing events remain in Google Calendar.'); }
      await load();
    } catch (failure) { setError(failure.response?.data?.message || 'Calendar request failed. Try again.'); }
    finally { setBusy(false); }
  }
  return <div className="advising-content"><div className="page-heading"><div><p className="eyebrow">MY SCHEDULE</p><h1>Calendar synchronization</h1>
    <p>Connect Google Calendar to keep your processed university schedule up to date.</p></div><RefreshButton disabled={busy} onClick={load} /></div>
    {error && <p role="alert" className="form-error">{error} <button disabled={busy} onClick={load}>Retry</button></p>}
    {notice && <p role="status" className="info-strip">{notice}</p>}
    {!data && !error && <p role="status">Loading calendar connection…</p>}
    {data && <section className="data-card calendar-card">
      <div className="calendar-card__header">
        <h2>Google Calendar</h2>
        {/* The connection state is the button: Connect when disconnected, Disconnect (turns red on hover) when connected. */}
        {data.connected
          ? <button type="button" className="calendar-status-button calendar-status-button--connected" disabled={busy} onClick={() => act('disconnect')}>Disconnect</button>
          : <button type="button" className="calendar-status-button primary" disabled={busy || !data.configured} onClick={() => act('connect')}>Connect</button>}
      </div>
      <p>Weekly events cover the teaching periods in the university, including room and instructor when available. A separate GUC calendar is created. Only processed schedules are synchronized.</p>
      {data.message && <p role="status">{data.message}</p>}
      {data.lastSyncedAt && <p>Last checked: {formatDateTime(data.lastSyncedAt)}</p>}
      {data.connected && <div className="actions">
        <button type="button" className="secondary" disabled={busy || !data.configured || data.status === 'Reconnect Required'} onClick={() => act('sync')}>Sync now</button>
        {data.status === 'Reconnect Required' && <button type="button" className="primary" disabled={busy || !data.configured} onClick={() => act('connect')}>Reconnect</button>}
      </div>}
      <p className="muted">Changes to a processed schedule are checked automatically about once a minute. Reopened schedules are removed from the synchronized calendar until processed again. Disconnecting stops future updates and leaves existing events in place.</p>
      {!data.configured && <p className="calendar-disclaimer" role="note">Google Calendar connections have not been configured yet. Please contact the administrator.</p>}
    </section>}
  </div>;
}
