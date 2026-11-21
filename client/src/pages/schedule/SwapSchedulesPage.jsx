import PageHeader from '../../components/layout/PageHeader';
import RequestStatusButtons from '../../components/student/RequestStatusButtons';
import { formatDateTime } from '../../utils/presentation';
import { useCallback, useEffect, useState } from 'react';
import { useDeadline } from '../../hooks/useDeadline';
import TimetableGrid from '../../components/schedule/TimetableGrid';
import { completeSwapRequest, getEligibleSwapRequests, getEligibleSwaps, getMySwapRequests, submitSwapRequest, withdrawSwapRequest } from '../../api/viewStudentScheduleApi';
import StudentRecordSections from '../../components/coordinator/StudentRecordSections';
import MultiFilterSelect from '../../components/common/MultiFilterSelect';
import PortalSelect from '../../components/common/PortalSelect';
import TableDetailRow from '../../components/layout/TableDetailRow';
import Modal from '../../components/admin/Modal';
import StatusBadge from '../../components/layout/StatusBadge';

const SwapSchedulesPage = () => {
  const [revision, setRevision] = useState(0);
  const [selectedIncomingId, setSelectedIncomingId] = useState(null);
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
    <PageHeader eyebrow="STUDENT WORKSPACE" title="Whole-schedule swaps" description="Request another group or complete an anonymous request matching your registered courses."  />
    <div className="resource-state" role="alert">{error}<button type="button" className="secondary" onClick={() => { setLoading(true); refresh(); }}>Retry</button></div>
  </div>;

  return <div className="swap-workspace student-record-page">
    <PageHeader eyebrow="STUDENT WORKSPACE" title="Whole-schedule swaps" description="Request another group or complete an anonymous request matching your registered courses."  />
    {data?.term && <p className="info-strip">Swap deadline · {formatDateTime(data.term.normalStudentSwapDeadline)} · Cairo</p>}
    {closed && <p role="status">The swap deadline has passed. Open requests are expired and swaps are closed.</p>}
    {error && <p role="alert" style={{ color: '#b42318' }}>{error}</p>}

    <StudentRecordSections label="Swap workspace" sections={[{ id: 'request', label: 'Request a group', content: <section aria-labelledby="new-swap-request-heading" >
      <h2 id="new-swap-request-heading">Request a different group</h2>
      <p>Your current group is {data?.currentSchedule?.studyGroup || 'shown in your processed schedule'}. Choose one or more destination groups you would accept; your timetable stays unchanged until a swap is completed.</p>
      {activeRequest && <p role="status">You have an open request for groups {activeRequest.desiredGroups.join(', ')}. Withdraw it before submitting another.</p>}
      {!groupNumbers.length ? <p>No eligible destination groups are available for your registered courses.</p> : <MultiFilterSelect label="Destination groups" value={activeRequest ? activeRequest.desiredGroups.map(String) : selectedGroups} options={groupNumbers.map(group => ({ value: group, label: `Group ${group}` }))} disabled={closed || Boolean(activeRequest) || busyId === 'submit'} onChange={setSelectedGroups} />}
      <button type="button" className="primary" style={{ marginTop: 14 }} disabled={closed || Boolean(activeRequest) || !selectedGroups.length || busyId === 'submit'} onClick={submit}>
        {busyId === 'submit' ? 'Submitting…' : 'Submit swap request'}
      </button>
    </section> }, { id: 'compare', label: 'Compare weekly schedules', content: <div className="swap-comparison-panels">
    <section aria-labelledby="eligible-groups-heading" className="swap-preview">
      <div>
        <h2 id="eligible-groups-heading">Preview eligible schedules</h2>
        <p>Previewing does not change your schedule or submit a request.</p>
        {!eligibleGroups.length ? <p>No eligible schedules found.</p> : <PortalSelect label="Preview schedule" value={selectedSchedule?._id || ''} onChange={event => setSelectedSchedule(eligibleGroups.find(item => item._id === event.target.value) || null)}><option value="">Choose a schedule</option>{eligibleGroups.map(item => <option key={item._id} value={item._id}>Group {item.studyGroup}{item.tutorialNumber ? ` · Tutorial/Lab ${item.tutorialNumber}` : ''}</option>)}</PortalSelect>}
      </div>
      <div>{selectedSchedule ? <><h3>Group {selectedSchedule.studyGroup}{selectedSchedule.tutorialNumber ? ` · Tutorial/Lab ${selectedSchedule.tutorialNumber}` : ''}</h3><TimetableGrid slots={selectedSchedule.assignedSlots} showDaysOff /></>
        : <p>Select an eligible schedule to preview its weekly timetable.</p>}</div>
    </section>
    {data?.currentSchedule && <section aria-labelledby="current-schedule-heading" >
      <h2 id="current-schedule-heading">Your current processed schedule · Group {data.currentSchedule.studyGroup}</h2>
      <p>This group and schedule are loaded from your processed record and cannot be edited here.</p>
      <TimetableGrid slots={data.currentSchedule.assignedSlots} showDaysOff />
    </section>}
    </div> }, { id: 'available', label: 'Available swaps', content: <section aria-labelledby="open-swap-requests-heading" >
      <h2 id="open-swap-requests-heading">Requests you can complete</h2>
      <p>Requesters are anonymous. Each request includes their full processed schedule and the groups they would accept.</p>
      {activeRequest && incoming.length > 0 && <p>Completing another student's swap withdraws your open request because your current group will change.</p>}
      {!!incoming.length && <div className="table-scroll"><table><thead><tr><th>Current group</th><th>Requested groups</th><th>Registered courses</th></tr></thead><tbody>{incoming.map(request => <TableDetailRow key={request.id} onOpen={() => setSelectedIncomingId(request.id)}><td>{request.requesterGroup}</td><td>{request.desiredGroups.join(', ')}</td><td>{request.schedule.selectedCourses.map(course => course.courseCode).join(', ')}</td></TableDetailRow>)}</tbody></table></div>}
      {!incoming.length ? <p>No open requests match your current group and registered courses.</p> : <>
        {incoming.filter(request => request.id === selectedIncomingId).map(request => <Modal variant="workspace" key={request.id} title={`Review swap to group ${request.requesterGroup}`} busy={!!busyId} onClose={() => setSelectedIncomingId(null)}><article className="modal-body">
          <h3>Current group {request.requesterGroup} · wants {request.desiredGroups.join(', ')}</h3>
          <p>Registered courses: {request.schedule.selectedCourses.map(course => course.courseCode).join(', ')}</p>
          <TimetableGrid slots={request.schedule.assignedSlots} />
          <button type="button" className="primary" disabled={closed || busyId === request.id} onClick={() => act(request.id, completeSwapRequest)}>
            {busyId === request.id ? 'Completing…' : `Move to group ${request.requesterGroup}`}
          </button>
        </article></Modal>)}
      </>}
    </section> }, { id: 'history', label: 'My swap requests', content: <section aria-labelledby="my-swap-requests-heading" >
      <h2 id="my-swap-requests-heading">My swap requests</h2>
      <RequestStatusButtons statuses={['Open', 'Completed', 'Withdrawn', 'Expired']} selected={historyStatus} onSelect={setHistoryStatus} label="My swap request status" />
      {!visibleRequests.length ? <p>{!mine.length ? 'You have no swap requests for the current term.' : `You have no ${historyStatus.toLowerCase()} swap requests for the current term.`}</p> : <div className="table-scroll"><table><thead><tr><th>Status</th><th>Group change</th><th>Action</th></tr></thead><tbody>
        {visibleRequests.map(request => <TableDetailRow key={request.id}>
          <td><StatusBadge>{request.status}</StatusBadge></td>
          <td>{request.status === 'Completed'
            ? `You moved from group ${request.myGroup} to group ${request.otherGroup}`
            : request.role === 'requester'
              ? `Your group ${request.requesterGroup}; requested groups ${request.desiredGroups.join(', ')}`
              : `You moved from group ${request.responderGroup} to group ${request.requesterGroup}`}</td>
          <td>
          {request.status === 'Open' && request.role === 'requester' && <button type="button" className="secondary" disabled={closed || busyId === request.id} onClick={() => act(request.id, withdrawSwapRequest)}>
            {busyId === request.id ? 'Withdrawing…' : 'Withdraw request'}
          </button>}
          </td></TableDetailRow>)}
      </tbody></table></div>}
    </section> }]} />


  </div>;
};

export default SwapSchedulesPage;
