import StatusBadge from '../layout/StatusBadge';
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { getSlotChangeComparison, getSlotChangeRequest } from '../../api/slotChangeAdjudicationApi';
import { errorMessage } from '../../api/errorMessage';
import SlotClashComparisonView from './SlotClashComparisonView';
import SlotDecisionActions from './SlotDecisionActions';
import { componentLabels, formatDateTime, formatSlot } from './slotFormat';

function Section({ title, children }) {
  return <section className="sc-section"><h3>{title}</h3>{children}</section>;
}

/* Reqs 46-48: details, slot comparison and decision for the request selected from the list. `onClose` must be a stable callback. */
export default function SlotChangeDetailDrawer({ requestId, onClose, onChanged }) {
  const [result, setResult] = useState({ requestId: null, data: null, error: '' });
  const [comparisonResult, setComparisonResult] = useState({ requestId: null, data: null, error: '' });
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const [revision, setRevision] = useState(0);
  const closeButton = useRef(null);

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

  useEffect(() => {
    const opener = document.activeElement;
    closeButton.current?.focus();
    const onKeyDown = event => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('keydown', onKeyDown); opener?.focus?.(); };
  }, [onClose]);

  const loading = result.requestId !== requestId;
  const request = result.data?.request;
  const schedule = result.data?.schedule;
  const comparisonLoading = pending && comparisonResult.requestId !== requestId;
  const decision = result.data?.decision;
  const comparison = comparisonResult.requestId === requestId ? comparisonResult.data : null;
  const afterDecision = () => { setSelectedSlotId(''); setRevision(value => value + 1); onChanged?.(); };

  return <div className="sc-backdrop" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <aside className="sc-drawer" role="dialog" aria-modal="true" aria-labelledby="sc-drawer-title" aria-busy={loading}>
      <header className="sc-drawer__header">
        <div>
          <p className="eyebrow">SLOT-CHANGE REQUEST</p>
          <h2 id="sc-drawer-title">{request ? `${request.course.code} ${componentLabels[request.componentType] ?? request.componentType}` : 'Request details'}</h2>
          {request && <StatusBadge>{request.status}</StatusBadge>}
        </div>
        <button ref={closeButton} type="button" className="icon-button" aria-label="Close request details" onClick={onClose}><X size={20} /></button>
      </header>

      {loading && <p role="status">Loading request…</p>}
      {!loading && result.error && <div role="alert">
        <p className="form-error">{result.error}</p>
        <button type="button" className="secondary" onClick={() => setRevision(value => value + 1)}>Retry</button>
      </div>}

      {request && <div className="sc-drawer__body">
        <Section title="Student">
          <p><strong>{request.student?.fullName}</strong> · {request.student?.studentId ?? 'No student ID'}</p>
          <p className="muted">{request.student?.email} · {request.student?.major ?? 'Undeclared major'}
            {request.student?.currentSemester ? ` · Semester ${request.student.currentSemester}` : ''}</p>
          <p>Advisor: {request.advisor ? `${request.advisor.fullName} (${request.advisor.email})` : 'No advisor assigned'}</p>
        </Section>
        <Section title="Slot the student wants to change">
          <p>{request.course.code} – {request.course.name}</p>
          <p>{componentLabels[request.componentType] ?? request.componentType}: {formatSlot(request.currentSlot)}</p>
          <p className="muted">{request.term ? `${request.term.name} · ${request.term.academicYear}` : 'Term unavailable'}</p>
        </Section>
        <Section title="Student's preference">
          <p>{request.preferenceNote || 'No preference note was provided.'}</p>
          <p className="muted">Submitted {formatDateTime(request.submittedAt)}</p>
        </Section>
        <Section title="Schedule">
          <p>{schedule ? `${schedule.status} · version ${schedule.version}` : 'Schedule unavailable'}</p>
        </Section>
        {pending && <Section title="Compare with available slots">
          {comparisonLoading && <p role="status">Loading comparison…</p>}
          {!comparisonLoading && comparisonResult.error && <div role="alert">
            <p className="form-error">{comparisonResult.error}</p>
            <button type="button" className="secondary" onClick={() => setRevision(value => value + 1)}>Retry</button>
          </div>}
          {comparison && <SlotClashComparisonView comparison={comparison} selectedSlotId={selectedSlotId}
            onSelect={decision?.canApprove ? setSelectedSlotId : undefined} />}
        </Section>}
        {pending && decision && <Section title="Decision">
          <SlotDecisionActions requestId={requestId} studentName={request.student?.fullName ?? 'the student'} schedule={schedule}
            decision={decision} comparison={comparison} selectedSlotId={selectedSlotId} onDecided={afterDecision} />
        </Section>}
        {request.status !== 'Pending' && <Section title="Outcome">
          {request.resolvedBy
            ? <p>{request.status} by {request.resolvedBy.fullName} ({request.resolvedBy.role}) on {formatDateTime(request.resolvedAt)}</p>
            : <p>This request was {request.status.toLowerCase()}.</p>}
          {request.responseNote && <p>Response note: {request.responseNote}</p>}
          {request.status === 'Approved' && <p>Approved replacement slot: {formatSlot(request.approvedReplacementSlot)}</p>}
        </Section>}
      </div>}
    </aside>
  </div>;
}
