import { formatDateTime } from '../../utils/presentation';
import { useEffect, useState } from 'react';
import client from '../../api/axiosClient';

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
    <p>Connect Google Calendar to keep your processed university schedule up to date.</p></div></div>
    {error && <p role="alert" className="form-error">{error} <button disabled={busy} onClick={load}>Retry</button></p>}
    {notice && <p role="status" className="info-strip">{notice}</p>}
    {!data && !error && <p role="status">Loading calendar connection…</p>}
    {data && <section className="data-card" style={{padding:24}}><h2>Google Calendar</h2><p>Status: <strong>{data.status}</strong></p>
      <p>Weekly events cover the teaching period in the university timezone (Africa/Cairo), including room and instructor when available.</p>
      <p>A separate GUC schedule calendar is created. Only processed schedules are synchronized. Your Google password is entered only on Google’s consent page.</p>
      {!data.configured && <p>Google Calendar connections have not been configured yet. Please contact the administrator.</p>}
      {data.message && <p role="status">{data.message}</p>}
      {data.lastSyncedAt && <p>Last checked: {formatDateTime(data.lastSyncedAt)}</p>}
      <div className="actions"><button className="primary" disabled={busy || !data.configured} onClick={() => act('connect')}>{data.connected ? 'Reconnect Google Calendar' : 'Connect Google Calendar'}</button>
        {data.connected && <><button disabled={busy || !data.configured || data.status === 'Reconnect Required'} onClick={() => act('sync')}>Sync now</button>
          <button className="secondary" disabled={busy} onClick={() => act('disconnect')}>Disconnect</button></>}
      </div><p className="muted">Changes to a processed schedule are checked automatically about once a minute. Reopened schedules are removed from the synchronized calendar until processed again. Disconnecting stops future updates and leaves existing events in place.</p>
    </section>}
  </div>;
}
