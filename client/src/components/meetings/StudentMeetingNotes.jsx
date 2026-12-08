import { useEffect, useState } from 'react';
import { useAuth } from '../../context/authSession';
import { meetingPatch, meetingPost } from '../../api/advisingMeetingApi';
import { useMeetingResource } from './useMeetingResource';
import PortalState from '../layout/PortalState';
import PageNumbers from '../common/PageNumbers';
import { formatDateTime } from '../../utils/presentation';
import './meetings.css';

export default function StudentMeetingNotes({ studentId }) {
  const { user } = useAuth();
  const [page, setPage] = useState(1), [text, setText] = useState(''), [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const allowed = ['Advisor', 'Coordinator'].includes(user.role);
  const resource = useMeetingResource(`/notes/${studentId}?page=${page}&limit=10`, allowed);
  const reloadNotes = resource.reload;
  useEffect(() => {
    if (!allowed) return undefined;
    const refresh = () => { if (!document.hidden) reloadNotes(); };
    const timer = setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [allowed, reloadNotes]);
  if (!allowed) return null;
  const edit = note => { setEditing(note); setText(note.text); setError(''); setNotice(''); };
  const save = async event => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const result = editing ? await meetingPatch(`/notes/${studentId}/${editing.id}`, { text, version: editing.version })
        : await meetingPost(`/notes/${studentId}`, { text });
      setText(''); setEditing(null); setNotice(result.message); resource.reload();
    } catch (failure) { setError(failure.response?.data?.message || 'The note could not be saved.'); if ([403, 404].includes(failure.response?.status)) resource.reload(); }
    finally { setBusy(false); }
  };
  return <section className="data-card meeting-notes" aria-labelledby="meeting-notes-title">
    <div className="meeting-section-heading"><div><h2 id="meeting-notes-title">Advising notes</h2><p>Internal staff notes. Visible to the currently assigned Advisor and Coordinators.</p></div><button type="button" className="secondary" onClick={resource.reload} disabled={busy}>Refresh</button></div>
    {resource.loading && <PortalState tone="loading" title="Loading advising notes" />}
    {resource.error && <PortalState tone="error" title="Notes unavailable" description={resource.error} />}
    {notice && <p className="success-message" role="status">{notice}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {resource.data?.canAdd && <form onSubmit={save} className="meeting-note-form">
      <label>{editing ? 'Edit your note' : 'Add a note'}<textarea required maxLength={5000} rows={4} value={text} onChange={event => setText(event.target.value)} disabled={busy} /></label>
      <div className="meeting-actions"><button type="submit" className="primary" disabled={busy || !text.trim()}>{busy ? 'Saving…' : editing ? 'Save note' : 'Add note'}</button>
        {editing && <button type="button" className="secondary" disabled={busy} onClick={() => { setEditing(null); setText(''); }}>Cancel edit</button>}</div>
    </form>}
    {resource.data?.items.length === 0 && <PortalState compact title="No advising notes yet" />}
    <div className="meeting-note-list">{resource.data?.items.map(note => <article key={note.id}>
      <div className="meeting-section-heading"><strong>{note.authorName}</strong>{note.canEdit && <button className="text-button" type="button" disabled={busy} onClick={() => edit(note)}>Edit your note</button>}</div>
      <p className="meeting-preserve-text">{note.text}</p><small>Added {formatDateTime(note.createdAt)} · Updated {formatDateTime(note.updatedAt)} · Cairo{note.meetingId ? ' · Meeting summary' : ''}</small>
    </article>)}</div>
    {resource.data && <PageNumbers page={resource.data.page} total={resource.data.total} limit={resource.data.limit} noun="notes" onPage={value => { setPage(value); setEditing(null); setText(''); }} disabled={busy} />}
  </section>;
}
