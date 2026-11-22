import PageHeader from '../../components/layout/PageHeader';
import RequestStatusButtons from '../../components/student/RequestStatusButtons';
import { formatDateTime } from '../../utils/presentation';
import { useCallback, useEffect, useId, useState } from 'react';
import { useDeadline } from '../../hooks/useDeadline';
import TimetableGrid from '../../components/schedule/TimetableGrid';
import { completeSwapRequest, getEligibleSwapRequests, getEligibleSwaps, getMySwapRequests, submitSwapRequest, withdrawSwapRequest } from '../../api/viewStudentScheduleApi';

const swapTabs = [['request', 'Request a different group'], ['preview', 'Preview eligible schedule'], ['current', 'Your current processed schedule'], ['mine', 'My Swap Requests'], ['complete', 'Requests you can complete']];
const SwapSchedulesPage = () => {
  const [activeTab, setActiveTab] = useState('request');
  const tabId = useId();
  const panelProps = key => ({role:'tabpanel', id:`${tabId}-${key}-panel`, 'aria-labelledby':`${tabId}-${key}-tab`, hidden:activeTab !== key});
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState(null);
  const [eligibleGroups, setEligibleGroups] = useState([]);
  const [incoming, setIncoming] = useState([]);
  const [mine, setMine] = useState([]);
  const [historyStatus, setHistoryStatus] = useState('Open');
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
  const visibleRequests = mine.filter(item => item.status === historyStatus);
  const groupNumbers = [...new Set(eligibleGroups.map(item => String(item.studyGroup)).filter(Boolean))];

  if (loading) return <div className="resource-state">Loading whole-schedule swap requests...</div>;
  if (error && !data) return <div className="swap-workspace">
    <PageHeader eyebrow="STUDENT WORKSPACE" title="Schedule swaps" description="Request another group or complete an anonymous request matching your registered courses." />
    <div className="resource-state" role="alert">{error}</div>
  </div>;

  return <div className="swap-workspace">
    <PageHeader eyebrow="STUDENT WORKSPACE" title="Schedule swaps" description="Request another group or complete an anonymous request matching your registered courses." />
    {data?.term && <p className="info-strip">Swap deadline · {formatDateTime(data.term.normalStudentSwapDeadline)} · Cairo</p>}
    {closed && <p role="status">The swap deadline has passed. Open requests are expired and swaps are closed.</p>}
    {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}

    <div className="student-swap-tabs" role="tablist" aria-label="Course swap sections" onKeyDown={event => {
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      event.preventDefault();
      const index = swapTabs.findIndex(([key]) => key === activeTab);
      const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? swapTabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + swapTabs.length) % swapTabs.length;
      const next = swapTabs[nextIndex][0]; setActiveTab(next); document.getElementById(`${tabId}-${next}-tab`)?.focus();
    }}>{swapTabs.map(([key,label]) => <button type="button" role="tab" key={key} id={`${tabId}-${key}-tab`} aria-controls={`${tabId}-${key}-panel`} aria-selected={activeTab === key} tabIndex={activeTab === key ? 0 : -1} onClick={() => setActiveTab(key)}>{label}</button>)}</div>
    <div className="student-swap-panel" {...panelProps('request')}>
    <section aria-label="Request a different group" >
      <p>Your current group is {data?.currentSchedule?.studyGroup || 'shown in your processed schedule'}. Choose one or more destination groups you would accept; your timetable stays unchanged until a swap is completed.</p>
      {activeRequest && <p role="status">You have an open request for groups {activeRequest.desiredGroups.join(', ')}. Withdraw it before submitting another.</p>}
      {!groupNumbers.length ? <p>No eligible destination groups are available for your registered courses.</p> : <div className="swap-group-choices">
        {groupNumbers.map(group => {
          // Groups already chosen in the open request stay visible as ticked, greyed-out boxes.
          const requested = Boolean(activeRequest?.desiredGroups.map(String).includes(group));
          return <label key={group} className={`swap-group-choice${requested ? ' swap-group-choice--requested' : ''}`}>
            <input type="checkbox" checked={requested || selectedGroups.includes(group)} disabled={closed || Boolean(activeRequest) || busyId === 'submit'}
              onChange={event => setSelectedGroups(previous => event.target.checked ? [...previous, group] : previous.filter(item => item !== group))} />
            Group {group}{requested && <small>Requested</small>}
          </label>;
        })}
      </div>}
      <button type="button" className="primary" style={{ marginTop: 14 }} disabled={closed || Boolean(activeRequest) || !selectedGroups.length || busyId === 'submit'} onClick={submit}>
        {busyId === 'submit' ? 'Submitting…' : 'Submit swap request'}
      </button>
    </section>

    </div>
    <div className="student-swap-panel" {...panelProps('preview')}>
    <section aria-label="Preview eligible schedules" className="swap-preview">
      <div>
          <p>Previewing does not change your schedule or submit a request.</p>
        {!eligibleGroups.length ? <p>No eligible schedules found.</p> : <div className="swap-preview-options">
          {eligibleGroups.map(item => <button type="button" key={item._id} className="secondary" onClick={() => setSelectedSchedule(item)}>
            Group {item.studyGroup}{item.tutorialNumber ? ` · Tutorial/Lab ${item.tutorialNumber}` : ''}
          </button>)}
        </div>}
      </div>
      <div>{selectedSchedule ? <><h3>Group {selectedSchedule.studyGroup}{selectedSchedule.tutorialNumber ? ` · Tutorial/Lab ${selectedSchedule.tutorialNumber}` : ''}</h3><TimetableGrid slots={selectedSchedule.assignedSlots} showDaysOff /></>
        : <p>Select an eligible schedule to preview its weekly timetable.</p>}</div>
    </section>
    </div>
    <div className="student-swap-panel" {...panelProps('current')}>
    {!data?.currentSchedule && <p>No processed schedule is available.</p>}
    {data?.currentSchedule && <section aria-label="Your current processed schedule" >
      <p><strong>Group {data.currentSchedule.studyGroup}</strong></p>
      <p>This group and schedule are loaded from your processed record and cannot be edited here.</p>
      <TimetableGrid slots={data.currentSchedule.assignedSlots} showDaysOff />
    </section>}

    </div>
    <div className="student-swap-panel" {...panelProps('complete')}>
    <section aria-label="Requests you can complete" >
      <p>Requesters are anonymous. Each request includes their full processed schedule and the groups they would accept.</p>
      {activeRequest && incoming.length > 0 && <p>Completing another student's swap withdraws your open request because your current group will change.</p>}
      {!incoming.length ? <p>No open requests match your current group and registered courses.</p> : <div style={{ display: 'grid', gap: 16 }}>
        {incoming.map(request => <article key={request.id} style={{ borderTop: '1px solid #e5eaf0', paddingTop: 14 }}>
          <h3>Current group {request.requesterGroup} · wants {request.desiredGroups.join(', ')}</h3>
          <p>Registered courses: {request.schedule.selectedCourses.map(course => course.courseCode).join(', ')}</p>
          <TimetableGrid slots={request.schedule.assignedSlots} />
          <button type="button" className="primary" disabled={closed || busyId === request.id} onClick={() => act(request.id, completeSwapRequest)}>
            {busyId === request.id ? 'Completing…' : `Move to group ${request.requesterGroup}`}
          </button>
        </article>)}
      </div>}
    </section>

    </div>
    <div className="student-swap-panel" {...panelProps('mine')}>
    <section aria-label="My swap requests" >
      <RequestStatusButtons statuses={['Open', 'Completed', 'Withdrawn', 'Expired']} selected={historyStatus} onSelect={setHistoryStatus} label="My swap request status" />
      {!visibleRequests.length ? <p>{!mine.length ? 'You have no swap requests for the current term.' : `You have no ${historyStatus.toLowerCase()} swap requests for the current term.`}</p> : <div style={{ display: 'grid', gap: 12 }}>
        {visibleRequests.map(request => <article key={request.id} style={{ borderTop: '1px solid #e5eaf0', paddingTop: 12 }}>
          <strong>{request.status}</strong>
          <p>{request.status === 'Completed'
            ? `You moved from group ${request.myGroup} to group ${request.otherGroup}`
            : request.role === 'requester'
              ? `Your group ${request.requesterGroup}; requested groups ${request.desiredGroups.join(', ')}`
              : `You moved from group ${request.responderGroup} to group ${request.requesterGroup}`}</p>
          {request.status === 'Open' && request.role === 'requester' && <button type="button" className="secondary" disabled={closed || busyId === request.id} onClick={() => act(request.id, withdrawSwapRequest)}>
            {busyId === request.id ? 'Withdrawing…' : 'Withdraw request'}
          </button>}
        </article>)}
      </div>}
    </section>
    </div>
  </div>;
};

export default SwapSchedulesPage;
