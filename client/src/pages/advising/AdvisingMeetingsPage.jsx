import { useEffect, useId, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/authSession';
import { meetingDelete, meetingPatch, meetingPost } from '../../api/advisingMeetingApi';
import { useMeetingResource } from '../../components/meetings/useMeetingResource';
import Modal from '../../components/admin/Modal';
import PortalState from '../../components/layout/PortalState';
import PageNumbers from '../../components/common/PageNumbers';
import { formatDateTime } from '../../utils/presentation';
import '../../components/meetings/meetings.css';

const topics = ['Draft Review', 'Extra Hours', 'Graduation Plan', 'Academic Progress', 'Other'];
const statuses = ['Booked', 'Awaiting Attendance', 'Attended', 'Did Not Attend', 'Cancelled'];
const interval = item => `${formatDateTime(item.startsAt)} – ${new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo', hourCycle: 'h23' }).format(new Date(item.endsAt))} · Cairo`;
const errorText = error => error.response?.data?.message || 'The meeting action could not be completed.';
const profilePath = (role, student) => `${role === 'Advisor' ? '/advisor/advising-students' : '/coordinator/students'}/${student.id}`;

function ResourceFeedback({ resource }) {
  return <>{resource.loading && <PortalState tone="loading" title="Loading meeting information" />}
    {resource.error && <PortalState tone="error" title="Meeting information unavailable" description={resource.error} actionLabel="Try again" onAction={resource.reload} />}</>;
}

function ConversationReader({ threadId, onClose }) {
  const [before, setBefore] = useState('');
  const resource = useMeetingResource(`/conversations/${threadId}${before ? `?before=${before}` : ''}`);
  return <Modal title="Advising conversation" subtitle="Coordinator view · read only" onClose={onClose}>
    <div className="meeting-dialog"><ResourceFeedback resource={resource} />
      {resource.data?.messages.map(message => <article className="meeting-message" key={message.id}><strong>{message.senderName}</strong><small> · {formatDateTime(message.createdAt)} · Cairo</small><p className="meeting-preserve-text">{message.text}</p></article>)}
      {resource.data?.messages.length === 0 && <p>No messages in this conversation.</p>}
      <div className="meeting-actions">{resource.data?.more && <button className="secondary" type="button" onClick={() => setBefore(String(resource.data.messages[0].sequence))}>Older messages</button>}
        {before && <button className="secondary" type="button" onClick={() => setBefore('')}>Latest messages</button>}</div>
    </div>
  </Modal>;
}

function UnansweredTable({ items, role, onRead }) {
  return <div className="meeting-table-wrap"><table><thead><tr><th>Student</th><th>Advisor</th><th>Waiting since</th><th>Response clock</th><th>Action</th></tr></thead><tbody>
    {items.map(item => <tr key={item.threadId}><td>{item.student.fullName}<br /><small>{item.student.studentId}</small></td><td>{item.advisor.fullName}</td>
      <td>{formatDateTime(item.waitingSince)}</td><td>{Math.floor(item.unansweredHours)} hours<br /><span className="meeting-status" data-status={item.overdue ? 'Did Not Attend' : 'Booked'}>{item.overdue ? 'Overdue' : 'Awaiting reply'}</span></td>
      <td>{role === 'Coordinator' ? <button className="text-button" type="button" onClick={() => onRead(item.threadId)}>Read conversation</button>
        : <button className="text-button" type="button" onClick={() => window.dispatchEvent(new CustomEvent('advising-chat:student', { detail: item.student.id }))}>Reply in chat</button>}</td></tr>)}
  </tbody></table></div>;
}

function CoordinatorOversight() {
  const [from, setFrom] = useState(''), [to, setTo] = useState(''), [thread, setThread] = useState(null);
  const params = new URLSearchParams();
  if (from) params.set('from', `${from}T00:00`);
  if (to) params.set('to', `${to}T23:59`);
  const resource = useMeetingResource(`/oversight?${params}`);
  return <>
    <section className="data-card"><div className="meeting-section-heading"><div><h2>Advising oversight</h2><p>Default workload window: the next seven days. Absences are counted for the current academic term.</p></div><button className="secondary" type="button" onClick={resource.reload}>Refresh</button></div>
      <div className="meeting-form"><label>Workload from<input type="date" value={from} onChange={event => setFrom(event.target.value)} /></label><label>Workload through<input type="date" value={to} onChange={event => setTo(event.target.value)} /></label></div>
      <ResourceFeedback resource={resource} />
      {resource.data && <><h3>Advisor workload</h3><div className="meeting-table-wrap"><table><thead><tr><th>Advisor</th><th>Published slots</th><th>Booked</th><th>Free</th><th>Status</th></tr></thead><tbody>
        {resource.data.workloads.map(row => <tr key={row.advisor.id}><td>{row.advisor.fullName}<br /><small>{row.advisor.email}</small></td><td>{row.published}</td><td>{row.booked}</td><td>{row.free}</td><td>{row.status}</td></tr>)}
      </tbody></table></div>{!resource.data.workloads.length && <p>No active Advisors.</p>}
      <h3>Repeated missed meetings</h3><p className="meeting-help">Three or more missed meetings in {resource.data.term?.name || 'the current academic term'}. Cancelled meetings are excluded.</p>
      {!resource.data.repeatedAbsences.length ? <p>No students have reached the absence threshold.</p> : <div className="meeting-table-wrap"><table><thead><tr><th>Student</th><th>Current Advisor</th><th>Missed meetings</th><th>Profile</th></tr></thead><tbody>
        {resource.data.repeatedAbsences.map(row => <tr key={row.student.id}><td>{row.student.fullName}<br /><small>{row.student.studentId}</small></td><td>{row.student.advisorName || 'Unassigned'}</td><td>{row.missed}</td><td><Link to={profilePath('Coordinator', row.student)}>View profile and notes</Link></td></tr>)}
      </tbody></table></div>}
      <h3>Messages awaiting an Advisor response</h3><p className="meeting-help">Flagged after 48 hours, excluding Fridays in Cairo. Reading a message does not count as replying.</p>
      {resource.data.unanswered.length ? <UnansweredTable items={resource.data.unanswered} role="Coordinator" onRead={setThread} /> : <p>No conversations are awaiting an Advisor reply.</p>}</>}
    </section>
    {thread && <ConversationReader key={thread} threadId={thread} onClose={() => setThread(null)} />}
  </>;
}

function CoordinatorConversations() {
  const [page, setPage] = useState(1), [thread, setThread] = useState(null);
  const resource = useMeetingResource(`/conversations?page=${page}&limit=10`);
  return <section className="data-card"><div className="meeting-section-heading"><h2>Student conversations</h2><button className="secondary" type="button" onClick={resource.reload}>Refresh</button></div>
    <ResourceFeedback resource={resource} />
    {resource.data?.items.length === 0 && <PortalState compact title="No conversations yet" />}
    {resource.data?.items.length > 0 && <div className="meeting-table-wrap"><table><thead><tr><th>Student</th><th>Advisor</th><th>Last message</th><th>Assignment</th><th>Action</th></tr></thead><tbody>
      {resource.data.items.map(item => <tr key={item.id}><td>{item.student.fullName}<br />{item.student.studentId}</td><td>{item.advisor.fullName}</td><td>{formatDateTime(item.lastMessageAt)}</td><td>{item.archived ? 'Previous assignment' : 'Current assignment'}</td><td><button className="text-button" type="button" onClick={() => setThread(item.id)}>Read conversation</button></td></tr>)}
    </tbody></table></div>}
    {resource.data && <PageNumbers page={page} total={resource.data.total} limit={resource.data.limit} noun="conversations" onPage={setPage} />}
    {thread && <ConversationReader key={thread} threadId={thread} onClose={() => setThread(null)} />}
  </section>;
}

export default function AdvisingMeetingsPage() {
  const { user } = useAuth(), [search, setSearch] = useSearchParams(), tabsId = useId();
  const { key: locationKey } = useLocation();
  const advisor = user.role === 'Advisor', student = user.role === 'Advising Student', coordinator = user.role === 'Coordinator';
  const tabs = coordinator ? [['oversight', 'Oversight'], ['appointments', 'Appointments'], ['conversations', 'Conversations']]
    : advisor ? [['appointments', 'Appointments'], ['availability', 'Office hours'], ['messages', 'Messages awaiting reply']]
      : [['appointments', 'My appointments'], ['availability', 'Book a meeting']];
  const [tabSelection, setTabSelection] = useState(null);
  const [pageSelection, setPageSelection] = useState(null), [slotPage, setSlotPage] = useState(1);
  const defaultTab = coordinator && !search.has('status') && !search.has('studentId') ? 'oversight' : 'appointments';
  const tab = tabSelection?.key === locationKey ? tabSelection.value : defaultTab;
  const page = pageSelection?.key === locationKey ? pageSelection.value : 1;
  const setTab = value => setTabSelection({ key: locationKey, value });
  const setPage = value => setPageSelection({ key: locationKey, value });
  const requestedStatus = search.get('status');
  const status = requestedStatus === '' || statuses.includes(requestedStatus) ? requestedStatus : student ? 'Booked' : '';
  const meetingId = search.get('meetingId');
  const showAppointments = (nextStatus, selectedMeetingId) => {
    const nextSearch = new URLSearchParams(search);
    nextSearch.set('status', nextStatus);
    if (selectedMeetingId) nextSearch.set('meetingId', selectedMeetingId);
    else nextSearch.delete('meetingId');
    setSearch(nextSearch, { replace: true });
  };
  const [dialog, setDialog] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [form, setForm] = useState({ startsAt: '', endsAt: '', durationMinutes: 30, mode: 'In Person', room: '', customLink: '' });
  const [topic, setTopic] = useState(topics[0]), [description, setDescription] = useState(''), [slotId, setSlotId] = useState('');
  const [reason, setReason] = useState(''), [attendance, setAttendance] = useState('Attended'), [note, setNote] = useState(''), [link, setLink] = useState('');
  const params = new URLSearchParams({ page, limit: 10 });
  if (status) params.set('status', status);
  if (meetingId) params.set('meetingId', meetingId);
  if (!student && search.get('studentId')) params.set('studentId', search.get('studentId'));
  const meetings = useMeetingResource(`?${params}`);
  const slots = useMeetingResource(`/office-hours?page=${slotPage}&limit=20`, !coordinator);
  const pending = useMeetingResource('/unanswered', advisor && tab === 'messages');
  const upcoming = useMeetingResource('?status=Booked&limit=1', student);
  const reloadMeetings = meetings.reload, reloadSlots = slots.reload, reloadUpcoming = upcoming.reload;
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) { reloadMeetings(); reloadSlots(); reloadUpcoming(); } }, 30000);
    return () => clearInterval(timer);
  }, [reloadMeetings, reloadSlots, reloadUpcoming]);
  const reload = () => { meetings.reload(); slots.reload(); upcoming.reload(); };
  const open = value => { setDialog(value); setError(''); setReason(''); setDescription(''); setNote(''); setAttendance('Attended'); setTopic(topics[0]); setSlotId(''); setLink(value.meeting?.joinUrl || ''); };
  const act = async work => {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await work();
      setNotice(result.message || 'Office hours published.');
      if (dialog?.type === 'book') showAppointments('Booked', result.id);
      if (dialog?.type === 'reschedule') showAppointments('Booked', dialog.meeting.id);
      setDialog(null);
      reload();
    }
    catch (failure) { setError(errorText(failure)); if ([403, 404, 409].includes(failure.response?.status)) reload(); }
    finally { setBusy(false); }
  };
  const submitDialog = event => {
    event.preventDefault();
    if (dialog.type === 'book') return act(() => meetingPost('', { slotId: dialog.slot.id, topic, description }));
    if (dialog.type === 'cancel') return act(() => meetingPost(`/${dialog.meeting.id}/cancel`, { version: dialog.meeting.version, reason }));
    if (dialog.type === 'reschedule') return act(() => meetingPost(`/${dialog.meeting.id}/reschedule`, { version: dialog.meeting.version, slotId }));
    if (dialog.type === 'outcome') return act(() => meetingPost(`/${dialog.meeting.id}/outcome`, { version: dialog.meeting.version, attendance, note }));
    if (dialog.type === 'link') return act(() => meetingPatch(`/${dialog.meeting.id}/link`, { version: dialog.meeting.version, customLink: link }));
  };
  return <div className="meeting-workspace">
    <header><h1>Advising meetings</h1><p>{coordinator ? 'Monitor appointment capacity, attendance, internal notes and student conversations.' : advisor ? 'Publish office hours, meet your assigned students and record the outcomes.' : 'Book a free appointment with your assigned Advisor.'} All times use Cairo.</p></header>
    <div className="meeting-tabs" role="tablist" aria-label="Advising meeting sections" onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault(); const index = tabs.findIndex(([key]) => key === tab);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      setTab(tabs[next][0]); document.getElementById(`${tabsId}-${tabs[next][0]}`)?.focus();
    }}>{tabs.map(([key, label]) => <button type="button" role="tab" id={`${tabsId}-${key}`} key={key} aria-controls={`${tabsId}-${key}-panel`} aria-selected={tab === key} tabIndex={tab === key ? 0 : -1} onClick={() => setTab(key)}>{label}</button>)}</div>
    {notice && <p className="success-message" role="status">{notice}</p>}
    {error && !dialog && <PortalState tone="error" title="Meeting action could not be completed" description={error} />}
    <div role="tabpanel" id={`${tabsId}-${tab}-panel`} aria-labelledby={`${tabsId}-${tab}`}>
    {tab === 'oversight' && <CoordinatorOversight />}
    {tab === 'conversations' && <CoordinatorConversations />}
    {tab === 'messages' && <section className="data-card"><div className="meeting-section-heading"><div><h2>Messages awaiting your reply</h2><p>The 48-hour response clock excludes Fridays. Follow-up messages do not reset the clock.</p></div><button className="secondary" type="button" onClick={pending.reload}>Refresh</button></div>
      <ResourceFeedback resource={pending} />{pending.data?.items.length ? <UnansweredTable items={pending.data.items} role="Advisor" /> : pending.data && <PortalState compact title="No unanswered student messages" />}</section>}
    {tab === 'appointments' && <section className="data-card" id="meeting-appointments"><div className="meeting-section-heading"><div><h2>{student ? 'My appointments' : 'Appointments'}</h2><p>Cancel or reschedule more than 2 hours before the start. Reminders are scheduled 24 hours and 1 hour before each meeting.</p></div><button type="button" className="secondary" onClick={reload} disabled={busy}>Refresh</button></div>
      <div className="meeting-form"><label>Meeting status<select value={status} onChange={event => showAppointments(event.target.value)}><option value="">All statuses</option>{statuses.map(value => <option key={value}>{value}</option>)}</select></label>
        {meetingId && <button type="button" className="secondary" onClick={() => showAppointments(status)}>Back to appointment list</button>}
      </div>
      <ResourceFeedback resource={meetings} />
      {meetings.data?.items.length === 0 && <PortalState compact title="No matching appointments" description={student ? 'Use Book a meeting to choose a free slot.' : 'Appointments will appear here after students book.'} />}
      <div className="meeting-cards">{meetings.data?.items.map(meeting => <article className="meeting-card" key={meeting.id}>
        <div className="meeting-section-heading"><h3>{meeting.topic}</h3><span className="meeting-status" data-status={meeting.status}>{meeting.status}</span></div>
        <p><strong>{interval(meeting)}</strong></p><p>{student ? `Advisor: ${meeting.advisor?.fullName}` : `Student: ${meeting.student?.fullName} (${meeting.student?.studentId || 'No student ID'})`}</p>
        {coordinator && <p>Advisor: {meeting.advisor?.fullName}</p>}<p>{meeting.mode}{meeting.room ? ` · ${meeting.room}` : ''}</p>
        {meeting.joinUrl && <p><a href={meeting.joinUrl} target="_blank" rel="noopener noreferrer">Open meeting link</a></p>}
        {meeting.description && <p className="meeting-preserve-text">{meeting.description}</p>}{meeting.cancelledReason && <p>Cancellation: {meeting.cancelledReason}</p>}
        <div className="meeting-actions">
          {!coordinator && meeting.canChange && <button type="button" className="secondary" disabled={busy} onClick={() => open({ type: 'cancel', meeting })}>Cancel meeting</button>}
          {!coordinator && meeting.canChange && <button type="button" className="secondary" disabled={busy} onClick={() => { setTab('availability'); open({ type: 'reschedule', meeting }); }}>Reschedule</button>}
          {advisor && meeting.canRecordAttendance && <button type="button" className="primary" disabled={busy} onClick={() => open({ type: 'outcome', meeting })}>Record attendance and notes</button>}
          {advisor && meeting.status === 'Booked' && meeting.mode === 'Online' && <button type="button" className="secondary" disabled={busy} onClick={() => open({ type: 'link', meeting })}>Update meeting link</button>}
          {!student && meeting.student && <Link to={profilePath(user.role, meeting.student)}>Student profile and notes</Link>}
        </div>
        <details className="meeting-history"><summary>Appointment history</summary><ul>{meeting.history?.map((item, index) => <li key={index}>{item.action} · {formatDateTime(item.at)}{item.startsAt ? ` · ${interval(item)}` : ''}</li>)}</ul></details>
      </article>)}</div>
      {meetings.data && <PageNumbers page={page} total={meetings.data.total} limit={meetings.data.limit} noun="appointments" onPage={setPage} disabled={busy} />}
    </section>}
    {tab === 'availability' && <>
      {advisor && <section className="data-card"><h2>Publish office hours</h2><p className="meeting-help">Default appointments last 30 minutes. An optional end time splits your office hours into consecutive appointment slots.</p>
        <form className="meeting-form" onSubmit={event => { event.preventDefault(); act(() => meetingPost('/office-hours', { ...form, durationMinutes: Number(form.durationMinutes), ...(form.endsAt ? {} : { endsAt: undefined }) })); }}>
          <label>Starts at · Cairo<input type="datetime-local" required value={form.startsAt} onChange={event => setForm({ ...form, startsAt: event.target.value })} /></label>
          <label>Office hours end · Cairo (optional)<input type="datetime-local" value={form.endsAt} onChange={event => setForm({ ...form, endsAt: event.target.value })} /></label>
          <label>Appointment duration (minutes)<input type="number" required min="5" max="240" value={form.durationMinutes} onChange={event => setForm({ ...form, durationMinutes: event.target.value })} /></label>
          <label>Meeting mode<select value={form.mode} onChange={event => setForm({ ...form, mode: event.target.value })}><option>In Person</option><option>Online</option></select></label>
          {form.mode === 'In Person' ? <label>Room<input required maxLength={200} value={form.room} onChange={event => setForm({ ...form, room: event.target.value })} /></label>
            : <label>Your meeting link<input type="url" required maxLength={2000} placeholder="https://…" value={form.customLink} onChange={event => setForm({ ...form, customLink: event.target.value })} /><small>Paste a meeting link from any provider. Your booked student can open it from their appointment.</small></label>}
          <div className="meeting-actions"><button type="submit" className="primary" disabled={busy}>{busy ? 'Publishing…' : 'Publish office hours'}</button></div>
        </form>
      </section>}
      <section className="data-card"><div className="meeting-section-heading"><div><h2>{advisor ? 'Published office hours' : 'Available appointments'}</h2><p>{student ? 'One upcoming meeting at a time. Only your assigned Advisor’s free slots are shown.' : 'Availability for the next 30 days. Booked slots must be cancelled before removing their availability.'}</p></div><button type="button" className="secondary" disabled={busy} onClick={reload}>Refresh</button></div>
        <ResourceFeedback resource={slots} />
        {student && upcoming.error && <PortalState tone="error" compact title="Could not check your upcoming appointment" description={upcoming.error} actionLabel="Try again" onAction={upcoming.reload} />}
        {student && upcoming.data?.total > 0 && <PortalState tone="info" compact title="You already have an upcoming meeting" description="View My appointments to cancel or reschedule it." />}
        {slots.data?.items.length === 0 && <PortalState compact title="No available office hours" description={student ? 'Your assigned Advisor has no free slots in the next 30 days. You can contact them through Advising Chat.' : 'Publish a time above to offer appointments.'} />}
        <div className="meeting-cards">{slots.data?.items.map(slot => <article className="meeting-card" key={slot.id}><h3>{interval(slot)}</h3><p>{slot.advisor?.fullName}</p><p>{slot.mode}{slot.room ? ` · ${slot.room}` : ''}</p>
          {advisor ? <div className="meeting-actions"><span className="meeting-status">{slot.booked ? 'Booked' : 'Free'}</span><button type="button" className="secondary" disabled={busy || slot.booked} onClick={() => act(() => meetingDelete(`/office-hours/${slot.id}`))}>Remove availability</button></div>
            : <button className="primary" type="button" disabled={busy || upcoming.loading || Boolean(upcoming.error) || upcoming.data?.total > 0} onClick={() => open({ type: 'book', slot })}>Book appointment</button>}
        </article>)}</div>
        {slots.data && <PageNumbers page={slotPage} total={slots.data.total} limit={slots.data.limit} noun="available slots" onPage={setSlotPage} disabled={busy} />}
      </section>
    </>}
    </div>
    {dialog && <Modal title={({ book: 'Book advising meeting', cancel: 'Cancel meeting', reschedule: 'Reschedule meeting', outcome: 'Record attendance and notes', link: 'Update meeting link' })[dialog.type]} onClose={() => setDialog(null)} busy={busy}>
      <form className="meeting-dialog" onSubmit={submitDialog}>
        <p>{interval(dialog.slot || dialog.meeting)}</p>
        {dialog.type === 'book' && <><label>Meeting topic<select value={topic} onChange={event => setTopic(event.target.value)}>{topics.map(value => <option key={value}>{value}</option>)}</select></label><label>Details for your Advisor (optional)<textarea rows={3} maxLength={2000} value={description} onChange={event => setDescription(event.target.value)} /></label></>}
        {dialog.type === 'cancel' && <label>Reason (optional)<textarea rows={3} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} /></label>}
        {dialog.type === 'reschedule' && <><label>New available appointment<select value={slotId} required onChange={event => setSlotId(event.target.value)}><option value="">Choose a slot</option>{slots.data?.items.filter(item => !item.booked).map(slot => <option value={slot.id} key={slot.id}>{interval(slot)} · {slot.mode}</option>)}</select></label><ResourceFeedback resource={slots} />{slots.data && <PageNumbers page={slotPage} total={slots.data.total} limit={slots.data.limit} noun="available slots" onPage={setSlotPage} disabled={busy} />}</>}
        {dialog.type === 'outcome' && <><label>Attendance<select value={attendance} onChange={event => setAttendance(event.target.value)}><option>Attended</option><option>Did Not Attend</option></select></label><label>Internal meeting summary (optional)<textarea rows={5} maxLength={5000} value={note} onChange={event => setNote(event.target.value)} /></label><p className="meeting-help">Saved as your note on the student profile. Hidden from the student.</p></>}
        {dialog.type === 'link' && <label>Your meeting link<input type="url" required maxLength={2000} value={link} onChange={event => setLink(event.target.value)} /></label>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="meeting-actions"><button type="submit" className="primary" disabled={busy || (dialog.type === 'reschedule' && !slotId)}>{busy ? 'Saving…' : 'Confirm'}</button><button type="button" className="secondary" disabled={busy} onClick={() => setDialog(null)}>Back</button></div>
      </form>
    </Modal>}
  </div>;
}
