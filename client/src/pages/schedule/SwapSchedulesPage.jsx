import PageHeader from '../../components/layout/PageHeader';
import RefreshButton from '../../components/layout/RefreshButton';
import PortalState from '../../components/layout/PortalState';
import ConfirmDialog from '../../components/layout/ConfirmDialog';
import { formatDateTime } from '../../utils/presentation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useDeadline } from '../../hooks/useDeadline';
import TimetableGrid from '../../components/schedule/TimetableGrid';
import { completeSwapRequest, getEligibleSwapRequests, getEligibleSwaps, getMySwapRequests, submitSwapRequest, withdrawSwapRequest } from '../../api/viewStudentScheduleApi';

const SwapSchedulesPage = () => {
  const [data, setData] = useState(null);
  const [eligibleGroups, setEligibleGroups] = useState([]);
  const [incoming, setIncoming] = useState([]);
  const [mine, setMine] = useState([]);
  const [selectedSchedule, setSelectedSchedule] = useState(null);
  const [selectedGroups, setSelectedGroups] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [notice, setNotice] = useState('');
  const inFlight = useRef(false);
  const generation = useRef(0);
  const mounted = useRef(false);
  const closed = useDeadline(data?.term?.normalStudentSwapDeadline, data?.availability);
  const load = useCallback(async (afterMutation = false) => {
    const request = ++generation.current;
    setLoading(true); setError(null);
    try {
      const [firstGroupPage, requestData, mineData] = await Promise.all([getEligibleSwaps(1, 100), getEligibleSwapRequests(), getMySwapRequests()]);
      const pageCount = Math.ceil(firstGroupPage.total / firstGroupPage.limit);
      const remainingPages = await Promise.all(Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) => getEligibleSwaps(index + 2, 100)));
      const groupData = { ...firstGroupPage, items: [
        ...firstGroupPage.items,
        ...remainingPages.flatMap(page => page.items),
      ] };
      if (!mounted.current || request !== generation.current) return;
      setError(null); setData(groupData); setEligibleGroups(groupData.items);
      setIncoming(requestData.items); setMine(mineData.items); setLoading(false);
      setNeedsRefresh(false);
      setSelectedSchedule(previous => previous ? groupData.items.find(item => item._id === previous._id) || null : null);
    } catch (err) {
      if (mounted.current && request === generation.current) {
        setError(afterMutation ? 'Your swap action was saved, but updated options could not be loaded. Retry before making another change.' : err.response?.data?.message || 'Failed to load swap options.');
        setLoading(false);
      }
    }
  }, []);
  const refresh = useCallback(() => { if (!inFlight.current) return load(); }, [load]);
  useEffect(() => {
    mounted.current = true;
    let active = true;
    queueMicrotask(() => { if (active) refresh(); });
    const refreshOnFocus = () => { if (!document.hidden) refresh(); };
    window.addEventListener('focus', refreshOnFocus);
    document.addEventListener('visibilitychange', refreshOnFocus);
    const timer = setInterval(refreshOnFocus, 30000);
    return () => { active = false; mounted.current = false; window.removeEventListener('focus', refreshOnFocus); document.removeEventListener('visibilitychange', refreshOnFocus); clearInterval(timer); };
  }, [refresh]);

  const act = async (id, action, successMessage) => {
    if (inFlight.current || closed || loading || needsRefresh) return;
    inFlight.current = true;
    setBusyId(id); setError(null); setNotice('');
    try {
      await action(id);
      if (!mounted.current) return;
      setNeedsRefresh(true); setSelectedGroups([]); setConfirmation(null); setNotice(successMessage);
      await load(true);
    } catch (err) {
      if (mounted.current) setError(err.response?.data?.message || 'The swap request could not be updated. Try again.');
    } finally { inFlight.current = false; if (mounted.current) setBusyId(null); }
  };
  const submit = () => {
    if (!selectedGroups.length || activeRequest) return;
    return act('submit', () => submitSwapRequest(selectedGroups), 'Swap request submitted. Your timetable remains unchanged until a swap is completed.');
  };
  const activeRequest = mine.find(item => item.role === 'requester' && item.status === 'Open');
  const groupNumbers = [...new Set(eligibleGroups.map(item => String(item.studyGroup)).filter(Boolean))];
  const busy = busyId !== null;
  const unavailable = closed || busy || loading || needsRefresh;
  const confirmationAvailable = confirmation && incoming.some(request => request.id === confirmation.id);
  const closeConfirmation = () => { if (!inFlight.current) setConfirmation(null); };

  if (!data) return <div className="swap-workspace">
    <PageHeader title="Whole-schedule swaps" description="Request another group or complete an anonymous request matching your registered courses." />
    {loading ? <PortalState tone="loading" title="Loading swap options" /> : <PortalState tone="error" title="Swap options could not be loaded" description={error} actionLabel="Retry" onAction={refresh} />}
  </div>;

  return <div className="swap-workspace">
    <PageHeader eyebrow="STUDENT WORKSPACE" title="Whole-schedule swaps" description="Request another group or complete an anonymous request matching your registered courses." actions={<RefreshButton onClick={refresh} disabled={!!busyId} />} />
    {data?.term && <p className="info-strip">Swap deadline · {formatDateTime(data.term.normalStudentSwapDeadline)} · Cairo</p>}
    {closed && <p role="status">The swap deadline has passed. Open requests are expired and swaps are closed.</p>}
    {loading && <p role="status">Refreshing swap options…</p>}
    {busy && <p role="status">Updating your swap request. Other swap actions are temporarily unavailable.</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <PortalState tone="error" title="Swap action or refresh could not be completed" description={error} actionLabel="Retry refresh" onAction={busy ? undefined : refresh} />}

    <section aria-labelledby="new-swap-request-heading" >
      <h2 id="new-swap-request-heading">Request a different group</h2>
      <p>Your current group is {data?.currentSchedule?.studyGroup || 'shown in your processed schedule'}. Choose one or more destination groups you would accept; your timetable stays unchanged until a swap is completed.</p>
      {activeRequest && <p role="status">You have an open request for groups {activeRequest.desiredGroups.join(', ')}. Withdraw it before submitting another.</p>}
      {!groupNumbers.length ? <p>No eligible destination groups are available for your registered courses.</p> : <div className="swap-group-choices">
        {groupNumbers.map(group => <label key={group} className="swap-group-choice">
          <input type="checkbox" checked={selectedGroups.includes(group)} disabled={unavailable || Boolean(activeRequest)}
            onChange={event => setSelectedGroups(previous => event.target.checked ? [...previous, group] : previous.filter(item => item !== group))} />
          Group {group}
        </label>)}
      </div>}
      <button type="button" className="primary" style={{ marginTop: 14 }} disabled={unavailable || Boolean(activeRequest) || !selectedGroups.length} onClick={submit}>
        {busyId === 'submit' ? 'Submitting…' : 'Submit swap request'}
      </button>
    </section>

    <section aria-labelledby="eligible-groups-heading" className="swap-preview">
      <div>
        <h2 id="eligible-groups-heading">Preview eligible schedules</h2>
        <p>Previewing does not change your schedule or submit a request.</p>
        {!eligibleGroups.length ? <p>No eligible schedules found.</p> : <div className="swap-preview-options">
          {eligibleGroups.map(item => <button type="button" key={item._id} className="secondary" disabled={busy} onClick={() => setSelectedSchedule(item)}>
            Group {item.studyGroup}{item.tutorialNumber ? ` · Tutorial/Lab ${item.tutorialNumber}` : ''}
          </button>)}
        </div>}
      </div>
      <div>{selectedSchedule ? <><h3>Group {selectedSchedule.studyGroup}{selectedSchedule.tutorialNumber ? ` · Tutorial/Lab ${selectedSchedule.tutorialNumber}` : ''}</h3><TimetableGrid slots={selectedSchedule.assignedSlots} showDaysOff /></>
        : <p>Select an eligible schedule to preview its weekly timetable.</p>}</div>
    </section>
    {data?.currentSchedule && <section aria-labelledby="current-schedule-heading" >
      <h2 id="current-schedule-heading">Your current processed schedule · Group {data.currentSchedule.studyGroup}</h2>
      <p>This group and schedule are loaded from your processed record and cannot be edited here.</p>
      <TimetableGrid slots={data.currentSchedule.assignedSlots} showDaysOff />
    </section>}

    <section aria-labelledby="open-swap-requests-heading" >
      <h2 id="open-swap-requests-heading">Requests you can complete</h2>
      <p>Requesters are anonymous. Each request includes their full processed schedule and the groups they would accept.</p>
      {activeRequest && incoming.length > 0 && <p>Completing another student's swap withdraws your open request because your current group will change.</p>}
      {!incoming.length ? <p>No open requests match your current group and registered courses.</p> : <div style={{ display: 'grid', gap: 16 }}>
        {incoming.map(request => <article key={request.id} style={{ borderTop: '1px solid #e5eaf0', paddingTop: 14 }}>
          <h3>Current group {request.requesterGroup} · wants {request.desiredGroups.join(', ')}</h3>
          <p>Registered courses: {request.schedule.selectedCourses.map(course => course.courseCode).join(', ')}</p>
          <TimetableGrid slots={request.schedule.assignedSlots} />
          <button type="button" className="primary" disabled={unavailable} onClick={() => { setError(null); setConfirmation(request); }}>
            {busyId === request.id ? 'Completing…' : `Move to group ${request.requesterGroup}`}
          </button>
        </article>)}
      </div>}
    </section>

    <section aria-labelledby="my-swap-requests-heading" >
      <h2 id="my-swap-requests-heading">My swap requests</h2>
      {!mine.length ? <p>You have no swap requests for the current term.</p> : <div style={{ display: 'grid', gap: 12 }}>
        {mine.map(request => <article key={request.id} style={{ borderTop: '1px solid #e5eaf0', paddingTop: 12 }}>
          <strong>{request.status}</strong>
          <p>{request.status === 'Completed'
            ? `You moved from group ${request.myGroup} to group ${request.otherGroup}`
            : request.role === 'requester'
              ? `Your group ${request.requesterGroup}; requested groups ${request.desiredGroups.join(', ')}`
              : `You moved from group ${request.responderGroup} to group ${request.requesterGroup}`}</p>
          {request.status === 'Open' && request.role === 'requester' && <button type="button" className="secondary" disabled={unavailable} onClick={() => act(request.id, withdrawSwapRequest, 'Swap request withdrawn.')}>
            {busyId === request.id ? 'Withdrawing…' : 'Withdraw request'}
          </button>}
        </article>)}
      </div>}
    </section>
    {confirmation && <ConfirmDialog title="Confirm whole-schedule swap"
      description={`Move from group ${data.currentSchedule?.studyGroup || 'your current group'} to group ${confirmation.requesterGroup}? This replaces your entire processed timetable.`}
      confirmLabel={`Confirm move to group ${confirmation.requesterGroup}`} busy={busy} confirmDisabled={unavailable || !confirmationAvailable}
      onClose={closeConfirmation} onConfirm={() => { if (confirmationAvailable) act(confirmation.id, completeSwapRequest, 'Whole-schedule swap completed.'); }}>
      {activeRequest && <p>Your open swap request will also be withdrawn when this swap completes.</p>}
      {closed && <p role="status">Swaps are closed. Cancel to return to your requests.</p>}
      {!confirmationAvailable && <p role="status">This request is no longer available. Cancel and choose another request.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </ConfirmDialog>}
  </div>;
};

export default SwapSchedulesPage;
