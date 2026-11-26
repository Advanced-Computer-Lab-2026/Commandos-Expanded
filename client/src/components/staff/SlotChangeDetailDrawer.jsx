import PortalState from '../layout/PortalState';
import StatusBadge from '../layout/StatusBadge';
import { useEffect, useState } from 'react';
import { getSlotChangeComparison, getSlotChangeRequest } from '../../api/slotChangeAdjudicationApi';
import { errorMessage } from '../../api/errorMessage';
import SlotClashComparisonView from './SlotClashComparisonView';
import SlotDecisionActions from './SlotDecisionActions';
import { componentLabels, formatDateTime, formatSlot } from './slotFormat';

/* Reqs 46-48: full-page request details, slot comparison and permission-controlled decisions. */
export default function SlotChangeDetailDrawer({ requestId, onChanged }) {
  const [result, setResult] = useState({ requestId: null, data: null, error: '' });
  const [comparisonResult, setComparisonResult] = useState({ requestId: null, data: null, error: '' });
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getSlotChangeRequest(requestId, controller.signal)
      .then(data => { if (!controller.signal.aborted) setResult({ requestId, data, error: '' }); })
      .catch(error => {
        if (!controller.signal.aborted) setResult({ requestId, data: null, error: errorMessage(error, 'Could not load this request.') });
      });
    return () => controller.abort();
  }, [requestId, revision]);

  const pending = result.data?.request.status === 'Pending';
  useEffect(() => {
    if (!pending) return undefined;
    const controller = new AbortController();
    getSlotChangeComparison(requestId, controller.signal)
      .then(data => { if (!controller.signal.aborted) setComparisonResult({ requestId, data, error: '' }); })
      .catch(error => {
        if (!controller.signal.aborted) setComparisonResult({ requestId, data: null, error: errorMessage(error, 'Could not load the slot comparison.') });
      });
    return () => controller.abort();
  }, [requestId, revision, pending]);

  const loading = result.requestId !== requestId;
  const request = result.data?.request;
  const schedule = result.data?.schedule;
  const comparisonLoading = pending && comparisonResult.requestId !== requestId;
  const decision = result.data?.decision;
  const comparison = comparisonResult.requestId === requestId ? comparisonResult.data : null;
  const afterDecision = () => { setSelectedSlotId(''); setRevision(value => value + 1); onChanged?.(); };

  const chosen = comparison?.alternatives?.find(slot => slot.slotId === selectedSlotId);
  return <article className="sc-detail-page" aria-busy={loading}>
    {loading && <PortalState tone="loading" compact title="Loading request" />}
    {!loading && result.error && <div role="alert"><p className="form-error">{result.error}</p><button type="button" className="secondary" onClick={() => setRevision(value => value + 1)}>Retry</button></div>}
    {request && <>
      <header className="sc-detail-heading"><div><h1>{request.student?.fullName ?? 'Unavailable student'}</h1><p>Student ID {request.student?.studentId ?? 'No student ID'} - {request.student?.major ?? 'Undeclared major'}{request.student?.currentSemester ? ` - Semester ${request.student.currentSemester}` : ''}</p></div><StatusBadge>{pending ? 'Pending review' : request.status}</StatusBadge></header>
      <dl className="sc-detail-facts">
        <div><dt>Course</dt><dd>{request.course.code} - {request.course.name}</dd></div><div><dt>Submitted (Cairo)</dt><dd>{formatDateTime(request.submittedAt)}</dd></div>
        <div><dt>Slot type</dt><dd>{componentLabels[request.componentType] ?? request.componentType}</dd></div><div><dt>Schedule</dt><dd>{schedule ? `${schedule.status} - version ${schedule.version}` : 'Schedule unavailable'}</dd></div>
        <div><dt>Academic term</dt><dd>{request.term ? `${request.term.name} - ${request.term.academicYear}` : 'Term unavailable'}</dd></div><div><dt>Student email</dt><dd>{request.student?.email ?? 'N/A'}</dd></div>
        <div><dt>Advisor</dt><dd>{request.advisor ? <>{request.advisor.fullName} - {request.advisor.email}</> : 'No advisor assigned'}</dd></div>
        <div><dt>Current slot</dt><dd>{formatSlot(request.currentSlot)}{request.currentSlot?.tutorialNumber ? ` - ${componentLabels[request.componentType]} ${request.currentSlot.tutorialNumber}` : ''}{comparison?.current && <span className="sc-current-slot-capacity">{comparison.current.remainingCapacity} of {comparison.current.maxCapacity} seats left</span>}</dd></div>
        <div className="sc-detail-fact-wide"><dt>Student's preference</dt><dd className="sc-detail-text">{request.preferenceNote || 'N/A'}</dd></div>
      </dl>
      <section className="sc-detail-main" aria-label={pending ? 'Request review' : 'Request outcome details'}>
        {pending && <section aria-label="Available replacement slots"><h2>Available replacement slots</h2>
          {comparisonLoading && <PortalState tone="loading" compact title="Loading comparison" />}
          {!comparisonLoading && comparisonResult.error && <div role="alert"><p className="form-error">{comparisonResult.error}</p><button type="button" className="secondary" onClick={() => setRevision(value => value + 1)}>Retry comparison</button></div>}
          {comparison && <SlotClashComparisonView comparison={comparison} selectedSlotId={selectedSlotId} onSelect={decision?.canApprove ? setSelectedSlotId : undefined} />}
        </section>}
      <section className="sc-detail-decision" aria-label={pending ? 'Request decision' : 'Request outcome'}>
        {pending ? <>{chosen && <div className="sc-detail-chosen"><h3>Selected replacement</h3><p>{formatSlot(chosen)}{chosen.tutorialNumber ? ` - ${componentLabels[request.componentType]} ${chosen.tutorialNumber}` : ''}</p></div>}
          {decision && <SlotDecisionActions key={requestId} requestId={requestId} studentName={request.student?.fullName ?? 'the student'} schedule={schedule} decision={decision} comparison={comparison} selectedSlotId={selectedSlotId} onDecided={afterDecision} />}
        </> : <><h2>Outcome</h2>{request.resolvedBy ? <p className={`sc-outcome-reviewer sc-outcome-reviewer--${request.status.toLowerCase()}`}><strong>{request.status} by</strong> {request.resolvedBy.fullName} ({request.resolvedBy.role}) on {formatDateTime(request.resolvedAt)}</p> : <p>This request was {request.status.toLowerCase()}.</p>}
          {request.responseNote && <p className="sc-detail-text sc-outcome-response"><strong>Response note:</strong> {request.responseNote}</p>}
          {request.status === 'Approved' && <p className="sc-outcome-replacement"><strong>Approved replacement slot:</strong> {formatSlot(request.approvedReplacementSlot)}{request.approvedReplacementSlot?.tutorialNumber ? ` - ${componentLabels[request.componentType]} ${request.approvedReplacementSlot.tutorialNumber}` : ''}</p>}
        </>}
      </section>
      </section>
    </>}
  </article>;
}
