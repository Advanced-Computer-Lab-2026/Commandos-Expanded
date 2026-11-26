import PortalState from '../../components/layout/PortalState';
import './swapSchedules.css';
import RequestStatusButtons from '../../components/student/RequestStatusButtons';
import { formatDateTime } from '../../utils/presentation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useDeadline } from '../../hooks/useDeadline';
import TimetableGrid from '../../components/schedule/TimetableGrid';
import { completeSwapRequest, getEligibleSwapRequests, getEligibleSwaps, getMySwapRequests, submitSwapRequest, withdrawSwapRequest } from '../../api/viewStudentScheduleApi';

const swapTabs = [['preview', 'Request a swap'], ['current', 'Your current processed schedule'], ['mine', 'My Swap Requests'], ['complete', 'Requests you can complete']];
const groupNumber = value => String(value ?? '').trim();

function getRequestOptions(data) {
  const currentGroup = groupNumber(data?.currentSchedule?.studyGroup);
  const groups = [...new Set(data?.items.map(item => groupNumber(item.studyGroup)))]
    .filter(group => currentGroup && group && group !== currentGroup);
  return { groups, scope: JSON.stringify([data?.term?._id, data?.currentSchedule?._id, currentGroup]) };
}

const SwapSchedulesPage = () => {
  const [activeTab, setActiveTab] = useState('preview');
  const tabId = useId();
  const panelProps = key => ({role:'tabpanel', id:`${tabId}-${key}-panel`, 'aria-labelledby':`${tabId}-${key}-tab`, hidden:activeTab !== key});
  const [revision, setRevision] = useState(0);
  const latestRevision = useRef(0);
  const [data, setData] = useState(null);
  const [incoming, setIncoming] = useState([]);
  const [mine, setMine] = useState([]);
  const [historyStatus, setHistoryStatus] = useState('Active');
  const [selectedSchedule, setSelectedSchedule] = useState(null);
  const [selection, setSelection] = useState({ scope: null, groups: [] });
  const [busyId, setBusyId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [submitError, setSubmitError] = useState(null);
  const closed = useDeadline(data?.term?.normalStudentSwapDeadline, data?.availability);
  const refresh = useCallback(() => {
    latestRevision.current += 1;
    setRevision(latestRevision.current);
  }, []);

  useEffect(() => {
    const refreshOnFocus = () => { if (!document.hidden) refresh(); };
    window.addEventListener('focus', refreshOnFocus);
    document.addEventListener('visibilitychange', refreshOnFocus);
    const timer = setInterval(refreshOnFocus, 30000);
    return () => { window.removeEventListener('focus', refreshOnFocus); document.removeEventListener('visibilitychange', refreshOnFocus); clearInterval(timer); };
  }, [refresh]);

  useEffect(() => {
    let cancelled = false;
    const isCurrent = () => !cancelled && revision === latestRevision.current;
    Promise.all([getEligibleSwaps(1, 100), getEligibleSwapRequests(), getMySwapRequests()])
      .then(async ([firstGroupPage, requestData, mineData]) => {
        if (!isCurrent()) return;
        const pageCount = Math.ceil(firstGroupPage.total / firstGroupPage.limit);
        const remainingPages = await Promise.all(Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) => getEligibleSwaps(index + 2, 100)));
        const groupData = { ...firstGroupPage, items: [
          ...firstGroupPage.items,
          ...remainingPages.flatMap(page => page.items),
        ] };
        if (!isCurrent()) return;
        setData(groupData);
        setIncoming(requestData.items); setMine(mineData.items); setLoading(false);
        setSelectedSchedule(previous => previous ? groupData.items.find(item => item._id === previous._id) || null : null);
        const { groups, scope } = getRequestOptions(groupData);
        setSelection(previous => ({
          scope,
          groups: previous.scope === scope ? previous.groups.filter(group => groups.includes(group)) : [],
        }));
      })
      .catch(err => { if (isCurrent()) { setError(err.response?.data?.message || 'Failed to load swap options.'); setLoading(false); } });
    return () => { cancelled = true; };
  }, [revision]);

  const activeRequest = mine.find(item => item.role === 'requester' && item.status === 'Open');
  const historyStatuses = ['Active', 'Completed', 'Withdrawn', 'Expired'];
  if (historyStatus === 'Saved' || mine.some(item => item.status === 'Saved')) historyStatuses.push('Saved');
  const visibleRequests = mine.filter(item => item.status === (historyStatus === 'Active' ? 'Open' : historyStatus));
  const submissionBlocked = closed || Boolean(activeRequest) || Boolean(busyId);
  const eligibleGroups = data?.items ?? [];
  const { groups: requestGroups, scope } = getRequestOptions(data);
  const desiredGroups = selection.scope === scope ? selection.groups : [];

  const toggleGroup = (group, checked) => {
    setSubmitError(null);
    setSelection(previous => {
      const groups = previous.scope === scope ? previous.groups : [];
      return { scope, groups: checked ? [...groups, group] : groups.filter(item => item !== group) };
    });
  };

  const act = async (id, operation, action) => {
    if (busyId || closed) return;
    setBusyId(`${operation}:${id}`); setError(null);
    try {
      const request = await action(id);
      refresh();
      if (operation === 'withdraw') {
        setMine(previous => previous.map(item => item.id === id ? { ...item, ...request } : item));
        setHistoryStatus('Withdrawn');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'The swap request could not be updated.');
      if (err.response?.status === 409) refresh();
    }
    finally { setBusyId(null); }
  };
  const submit = async event => {
    event.preventDefault();
    if (!desiredGroups.length || submissionBlocked) return;
    setBusyId('submit'); setSubmitError(null);
    try {
      const request = await submitSwapRequest(desiredGroups);
      refresh();
      if (!request?.id || request.status !== 'Open') {
        setSubmitError('The server did not confirm an active request. Check My Swap Requests before trying again.');
        return;
      }
      setMine(previous => [{ ...request, role: 'requester' }, ...previous.filter(item => item.id !== request.id)]);
      setSelection({ scope, groups: [] });
      setHistoryStatus('Active');
      setActiveTab('mine');
      document.getElementById(`${tabId}-mine-tab`)?.focus();
    } catch (err) {
      setSubmitError(err.response?.data?.message || 'The swap request could not be submitted.');
      if ([400, 409].includes(err.response?.status)) refresh();
    }
    finally { setBusyId(null); }
  };

  if (loading) return <div className="resource-state">Loading whole-schedule swap requests...</div>;
  if (error && !data) return <div className="swap-workspace">
    <h1 className="sr-only">Schedule swaps</h1>
    <div className="resource-state" role="alert">{error}</div>
  </div>;

  return <div className="swap-workspace">
    <h1 className="sr-only">Schedule swaps</h1>
    <div className="swap-topbar">
    <div className="student-swap-tabs" role="tablist" aria-label="Schedule swap sections" onKeyDown={event => {
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      event.preventDefault();
      const index = swapTabs.findIndex(([key]) => key === activeTab);
      const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? swapTabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + swapTabs.length) % swapTabs.length;
      const next = swapTabs[nextIndex][0]; setActiveTab(next); document.getElementById(`${tabId}-${next}-tab`)?.focus();
    }}>{swapTabs.map(([key,label]) => <button type="button" role="tab" key={key} id={`${tabId}-${key}-tab`} aria-controls={`${tabId}-${key}-panel`} aria-selected={activeTab === key} tabIndex={activeTab === key ? 0 : -1} onClick={() => setActiveTab(key)}>{label}</button>)}</div>
    {data?.term && <p className="swap-deadline">Swap deadline · {formatDateTime(data.term.normalStudentSwapDeadline)} · Cairo</p>}
    </div>
    {closed && <PortalState tone="info" compact title="Swaps are closed" description="The swap deadline has passed." />}
    {error && <PortalState tone="error" compact title="Schedule swap could not be completed" description={error} />}

    <div className="student-swap-panel" {...panelProps('preview')}>
    <form className="swap-request-form" onSubmit={submit}>
      <fieldset aria-describedby={`${tabId}-group-help`} disabled={submissionBlocked}>
        <legend>Desired groups</legend>
        <p id={`${tabId}-group-help`}>
          {activeRequest ? 'Withdraw your active request in My Swap Requests before submitting another.'
            : requestGroups.length ? 'Select every group you would be willing to move to.'
              : 'No other groups are eligible for a whole-schedule swap.'}
        </p>
        {requestGroups.length > 0 && <div className="swap-group-options">
          {requestGroups.map(group => <label key={group}>
            <input type="checkbox" checked={desiredGroups.includes(group)} onChange={event => toggleGroup(group, event.target.checked)} />
            Group {group}
          </label>)}
        </div>}
      </fieldset>
      {submitError && <p className="swap-request-error" role="alert">{submitError}</p>}
      {requestGroups.length > 0 && <div className="swap-request-actions">
        <button type="submit" className="primary" disabled={!desiredGroups.length || submissionBlocked}>
          {busyId === 'submit' ? 'Submitting…' : 'Submit swap request'}
        </button>
        <span role="status">{desiredGroups.length} {desiredGroups.length === 1 ? 'group' : 'groups'} selected</span>
      </div>}
    </form>
    {eligibleGroups.length > 0 && <section aria-labelledby={`${tabId}-preview-heading`} className="swap-preview">
      <h2 id={`${tabId}-preview-heading`}>Preview eligible schedules</h2>
      <div className="swap-preview-options">
        {eligibleGroups.map(item => <button type="button" key={item._id} className="secondary" aria-pressed={selectedSchedule?._id === item._id} onClick={() => setSelectedSchedule(item)}>
          Group {item.studyGroup}{item.tutorialNumber ? ` · Tutorial/Lab ${item.tutorialNumber}` : ''}
        </button>)}
      </div>
      {selectedSchedule && <div>
        <div className="swap-preview-heading">
          <h3>Group {selectedSchedule.studyGroup}{selectedSchedule.tutorialNumber ? ` / Tutorial/Lab ${selectedSchedule.tutorialNumber}` : ''}</h3>
        </div>
        <TimetableGrid slots={selectedSchedule.assignedSlots} showDaysOff />
      </div>}
    </section>}
    </div>
    <div className="student-swap-panel" {...panelProps('current')}>
    {!data?.currentSchedule && <PortalState compact title="No processed schedule" />}
    {data?.currentSchedule && <section aria-label="Your current processed schedule" >
      <TimetableGrid slots={data.currentSchedule.assignedSlots} showDaysOff />
    </section>}

    </div>
    <div className="student-swap-panel" {...panelProps('complete')}>
    <section aria-label="Requests you can complete" >
      {!incoming.length ? <PortalState compact title="No matching swap requests" description="Requests must match your current group and registered courses." /> : <div style={{ display: 'grid', gap: 16 }}>
        {incoming.map(request => <article key={request.id} style={{ borderTop: '1px solid #e5eaf0', paddingTop: 14 }}>
          <div className="swap-preview-heading">
            <h3>Current group {request.requesterGroup} - wants {request.desiredGroups.join(', ')}</h3>
            <button type="button" className="primary" disabled={closed || Boolean(busyId)} onClick={() => act(request.id, 'complete', completeSwapRequest)}>
              {busyId === `complete:${request.id}` ? 'Completing…' : `Move to group ${request.requesterGroup}`}
            </button>
          </div>
          <p>Registered courses: {request.schedule.selectedCourses.map(course => course.courseCode).join(', ')}</p>
          <TimetableGrid slots={request.schedule.assignedSlots} />
        </article>)}
      </div>}
    </section>

    </div>
    <div className="student-swap-panel" {...panelProps('mine')}>
    <section aria-label="My swap requests" >
      <RequestStatusButtons statuses={historyStatuses} selected={historyStatus} onSelect={setHistoryStatus} label="My swap request status" />
      {!visibleRequests.length ? <p>You have no {historyStatus.toLowerCase()} swap requests for the current term.</p> : <div className="swap-request-list">
        {visibleRequests.map(request => <article key={request.id}>
          <strong>{request.status === 'Open' ? 'Active' : request.status}</strong>
          <p id={`${tabId}-request-${request.id}`}>{request.status === 'Completed'
            ? `You moved from group ${request.myGroup} to group ${request.otherGroup}`
            : request.role === 'requester'
              ? `Your group ${request.requesterGroup}; requested groups ${request.desiredGroups.join(', ')}`
              : `You moved from group ${request.responderGroup} to group ${request.requesterGroup}`}</p>
          {['Open', 'Saved'].includes(request.status) && request.role === 'requester' && <div className="swap-request-actions">
            <button type="button" className="secondary" disabled={closed || Boolean(busyId)}
              aria-describedby={`${tabId}-request-${request.id}`} onClick={() => act(request.id, 'withdraw', withdrawSwapRequest)}>
              {busyId === `withdraw:${request.id}` ? 'Withdrawing…' : 'Withdraw request'}
            </button>
          </div>}
        </article>)}
      </div>}
    </section>
    </div>
  </div>;
};

export default SwapSchedulesPage;
