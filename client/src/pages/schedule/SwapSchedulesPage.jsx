import { useCallback, useEffect, useState } from 'react';
import { useDeadline } from '../../hooks/useDeadline';
import TimetableGrid from '../../components/schedule/TimetableGrid';
import { completeSwapRequest, getEligibleSwapRequests, getEligibleSwaps, getMySwapRequests, submitSwapRequest, withdrawSwapRequest } from '../../api/viewStudentScheduleApi';

const SwapSchedulesPage = () => {
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState(null);
  const [eligibleGroups, setEligibleGroups] = useState([]);
  const [incoming, setIncoming] = useState([]);
  const [mine, setMine] = useState([]);
  const [selectedSchedule, setSelectedSchedule] = useState(null);
  const [selectedGroups, setSelectedGroups] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const closed = useDeadline(data?.term?.normalStudentSwapDeadline, data?.availability);
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    const refreshOnFocus = () => { if (!document.hidden) refresh(); };
    window.addEventListener('focus', refreshOnFocus);
    document.addEventListener('visibilitychange', refreshOnFocus);
    const timer = setInterval(refreshOnFocus, 30000);
    return () => { window.removeEventListener('focus', refreshOnFocus); document.removeEventListener('visibilitychange', refreshOnFocus); clearInterval(timer); };
  }, [refresh]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getEligibleSwaps(1, 100), getEligibleSwapRequests(), getMySwapRequests()])
      .then(async ([firstGroupPage, requestData, mineData]) => {
        const pageCount = Math.ceil(firstGroupPage.total / firstGroupPage.limit);
        const remainingPages = await Promise.all(Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) => getEligibleSwaps(index + 2, 100)));
        const groupData = { ...firstGroupPage, items: [
          ...firstGroupPage.items,
          ...remainingPages.flatMap(page => page.items),
        ] };
        if (cancelled) return;
        setError(null); setData(groupData); setEligibleGroups(groupData.items);
        setIncoming(requestData.items); setMine(mineData.items); setLoading(false);
        setSelectedSchedule(previous => previous ? groupData.items.find(item => item._id === previous._id) || null : null);
      })
      .catch(err => { if (!cancelled) { setError(err.response?.data?.message || 'Failed to load swap options.'); setLoading(false); } });
    return () => { cancelled = true; };
  }, [revision]);

  const act = async (id, action) => {
    setBusyId(id); setError(null);
    try { await action(id); setSelectedGroups([]); refresh(); }
    catch (err) { setError(err.response?.data?.message || 'The swap request could not be updated.'); }
    finally { setBusyId(null); }
  };
  const submit = async () => {
    setBusyId('submit'); setError(null);
    try { await submitSwapRequest(selectedGroups); setSelectedGroups([]); refresh(); }
    catch (err) { setError(err.response?.data?.message || 'The swap request could not be submitted.'); }
    finally { setBusyId(null); }
  };
  const activeRequest = mine.find(item => item.role === 'requester' && item.status === 'Open');
  const groupNumbers = [...new Set(eligibleGroups.map(item => String(item.studyGroup)).filter(Boolean))];

  if (loading) return <div className="resource-state">Loading whole-schedule swap requests...</div>;
  if (error && !data) return <div className="resource-state" role="alert">{error}</div>;

  return <div className="page-container" style={{ padding: 24, display: 'grid', gap: 24 }}>
    <header className="page-heading">
      <h1>Whole-schedule swaps</h1>
      <p>Request a move to another group or complete an anonymous request that matches your current group and registered courses.</p>
      {data?.term && <p>Swap deadline: {new Date(data.term.normalStudentSwapDeadline).toLocaleString()}</p>}
      {closed && <p role="status">The swap deadline has passed. Open requests are expired and swaps are closed.</p>}
    </header>
    {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}

    {data?.currentSchedule && <section aria-labelledby="current-schedule-heading" style={{ border: '1px solid #dce2ea', borderRadius: 10, padding: 20 }}>
      <h2 id="current-schedule-heading">Your current processed schedule · Group {data.currentSchedule.studyGroup}</h2>
      <p>This group and schedule are loaded from your processed record and cannot be edited here.</p>
      <TimetableGrid slots={data.currentSchedule.assignedSlots} showDaysOff />
    </section>}

    <section aria-labelledby="new-swap-request-heading" style={{ border: '1px solid #dce2ea', borderRadius: 10, padding: 20 }}>
      <h2 id="new-swap-request-heading">Request a different group</h2>
      <p>Your current group and complete schedule come from your processed schedule and cannot be edited. Choose one or more groups you would accept.</p>
      {activeRequest && <p role="status">You have an open request for groups {activeRequest.desiredGroups.join(', ')}. Withdraw it before submitting another.</p>}
      {!groupNumbers.length ? <p>No eligible destination groups are available for your registered courses.</p> : <div style={{ display: 'grid', gap: 8 }}>
        {groupNumbers.map(group => <label key={group} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input type="checkbox" checked={selectedGroups.includes(group)} disabled={closed || Boolean(activeRequest) || busyId === 'submit'}
            onChange={event => setSelectedGroups(previous => event.target.checked ? [...previous, group] : previous.filter(item => item !== group))} />
          Group {group}
        </label>)}
      </div>}
      <button type="button" className="btn-primary" style={{ marginTop: 14 }} disabled={closed || Boolean(activeRequest) || !selectedGroups.length || busyId === 'submit'} onClick={submit}>
        {busyId === 'submit' ? 'Submitting…' : 'Submit swap request'}
      </button>
    </section>

    <section aria-labelledby="open-swap-requests-heading" style={{ border: '1px solid #dce2ea', borderRadius: 10, padding: 20 }}>
      <h2 id="open-swap-requests-heading">Requests you can complete</h2>
      <p>Requesters are anonymous. Each request includes their full processed schedule and the groups they would accept.</p>
      {activeRequest && incoming.length > 0 && <p>Completing another student's swap withdraws your open request because your current group will change.</p>}
      {!incoming.length ? <p>No open requests match your current group and registered courses.</p> : <div style={{ display: 'grid', gap: 16 }}>
        {incoming.map(request => <article key={request.id} style={{ borderTop: '1px solid #e5eaf0', paddingTop: 14 }}>
          <h3>Current group {request.requesterGroup} · wants {request.desiredGroups.join(', ')}</h3>
          <p>Registered courses: {request.schedule.selectedCourses.map(course => course.courseCode).join(', ')}</p>
          <TimetableGrid slots={request.schedule.assignedSlots} />
          <button type="button" className="btn-primary" disabled={closed || busyId === request.id} onClick={() => act(request.id, completeSwapRequest)}>
            {busyId === request.id ? 'Completing…' : `Move to group ${request.requesterGroup}`}
          </button>
        </article>)}
      </div>}
    </section>

    <section aria-labelledby="my-swap-requests-heading" style={{ border: '1px solid #dce2ea', borderRadius: 10, padding: 20 }}>
      <h2 id="my-swap-requests-heading">My swap requests</h2>
      {!mine.length ? <p>You have no swap requests for the current term.</p> : <div style={{ display: 'grid', gap: 12 }}>
        {mine.map(request => <article key={request.id} style={{ borderTop: '1px solid #e5eaf0', paddingTop: 12 }}>
          <strong>{request.status}</strong>
          <p>{request.status === 'Completed'
            ? `You moved from group ${request.myGroup} to group ${request.otherGroup}`
            : request.role === 'requester'
              ? `Your group ${request.requesterGroup}; requested groups ${request.desiredGroups.join(', ')}`
              : `You moved from group ${request.responderGroup} to group ${request.requesterGroup}`}</p>
          {request.status === 'Open' && request.role === 'requester' && <button type="button" className="btn-secondary" disabled={closed || busyId === request.id} onClick={() => act(request.id, withdrawSwapRequest)}>
            {busyId === request.id ? 'Withdrawing…' : 'Withdraw request'}
          </button>}
        </article>)}
      </div>}
    </section>

    <section aria-labelledby="eligible-groups-heading" style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 300px) minmax(0, 1fr)', gap: 20 }}>
      <div>
        <h2 id="eligible-groups-heading">Preview eligible schedules</h2>
        <p>Previewing does not change your schedule or submit a request.</p>
        {!eligibleGroups.length ? <p>No eligible schedules found.</p> : <div style={{ display: 'grid', gap: 8 }}>
          {eligibleGroups.map(item => <button type="button" key={item._id} className="btn-secondary" onClick={() => setSelectedSchedule(item)}>
            Group {item.studyGroup}{item.tutorialNumber ? ` · Tutorial/Lab ${item.tutorialNumber}` : ''}
          </button>)}
        </div>}
      </div>
      <div>{selectedSchedule ? <><h3>Group {selectedSchedule.studyGroup}{selectedSchedule.tutorialNumber ? ` · Tutorial/Lab ${selectedSchedule.tutorialNumber}` : ''}</h3><TimetableGrid slots={selectedSchedule.assignedSlots} showDaysOff /></>
        : <p>Select an eligible schedule to preview its weekly timetable.</p>}</div>
    </section>
  </div>;
};

export default SwapSchedulesPage;
