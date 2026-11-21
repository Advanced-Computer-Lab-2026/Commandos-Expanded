import StatusBadge from '../layout/StatusBadge';
import { useEffect, useState } from 'react';
import Modal from '../admin/Modal';
import { getSlotChangeComparison, getSlotChangeRequest } from '../../api/slotChangeAdjudicationApi';
import { errorMessage } from '../../api/errorMessage';
import SlotClashComparisonView from './SlotClashComparisonView';
import SlotDecisionActions from './SlotDecisionActions';
import { componentLabels, formatDateTime, formatSlot } from './slotFormat';

function Block({ title, className = '', children }) {
  return <section className={`removal-dialog-block ${className}`.trim()} aria-label={title}><h3>{title}</h3>{children}</section>;
}

/* Reqs 46-48: details, slot comparison and decision for the request selected from the list. `onClose` must be a stable callback. */
export default function SlotChangeDetailDrawer({ requestId, onClose, onChanged }) {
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

  return <Modal variant="sheet" title="Slot-change request" onClose={onClose} showClose={false}>
    <div className="removal-dialog slot-dialog" aria-busy={loading}>
      {loading && <p role="status">Loading request…</p>}
      {!loading && result.error && <div role="alert" className="slot-dialog-error">
        <p className="form-error">{result.error}</p>
        <button type="button" className="secondary" onClick={() => setRevision(value => value + 1)}>Retry</button>
      </div>}

      {request && <>
        <div className="removal-dialog-summary">
          <div>
            <h3>{request.student?.fullName ?? 'Unavailable student'}</h3>
            <p>{request.student?.studentId ?? 'No student ID'} · {request.student?.major ?? 'Undeclared major'}
              {request.student?.currentSemester ? ` · Semester ${request.student.currentSemester}` : ''}</p>
          </div>
          <StatusBadge>{request.status}</StatusBadge>
        </div>
        <dl className="removal-dialog-facts">
          <div><dt>Course</dt><dd>{request.course.code} · {request.course.name}</dd></div>
          <div><dt>Slot type</dt><dd>{componentLabels[request.componentType] ?? request.componentType}</dd></div>
          <div className="removal-dialog-wide"><dt>Slot to change</dt><dd>{formatSlot(request.currentSlot)}</dd></div>
          <div><dt>Academic term</dt><dd>{request.term ? `${request.term.name} · ${request.term.academicYear}` : 'Term unavailable'}</dd></div>
          <div><dt>Submitted</dt><dd>{formatDateTime(request.submittedAt)}</dd></div>
          <div><dt>Schedule</dt><dd>{schedule ? `${schedule.status} · version ${schedule.version}` : 'Schedule unavailable'}</dd></div>
          <div><dt>Student email</dt><dd>{request.student?.email ?? 'N/A'}</dd></div>
          <div className="removal-dialog-wide"><dt>Advisor</dt><dd>{request.advisor ? <>{request.advisor.fullName}<span>{request.advisor.email}</span></> : 'No advisor assigned'}</dd></div>
        </dl>
        <Block title="Student's preference"><p className="removal-dialog-text">{request.preferenceNote || 'N/A'}</p></Block>

        {pending && <Block title="Compare with available slots" className="slot-dialog-wide">
          {comparisonLoading && <p role="status">Loading comparison…</p>}
          {!comparisonLoading && comparisonResult.error && <div role="alert" className="slot-dialog-error">
            <p className="form-error">{comparisonResult.error}</p>
            <button type="button" className="secondary" onClick={() => setRevision(value => value + 1)}>Retry</button>
          </div>}
          {comparison && <SlotClashComparisonView comparison={comparison} selectedSlotId={selectedSlotId}
            onSelect={decision?.canApprove ? setSelectedSlotId : undefined} />}
        </Block>}
        {pending && decision && <Block title="Decision" className="slot-dialog-wide">
          <SlotDecisionActions requestId={requestId} studentName={request.student?.fullName ?? 'the student'} schedule={schedule}
            decision={decision} comparison={comparison} selectedSlotId={selectedSlotId} onDecided={afterDecision} />
        </Block>}
        {request.status !== 'Pending' && <Block title="Outcome" className="removal-dialog-response">
          {request.resolvedBy
            ? <p className="removal-dialog-text">{request.status} by {request.resolvedBy.fullName} ({request.resolvedBy.role}) on {formatDateTime(request.resolvedAt)}</p>
            : <p className="removal-dialog-text">This request was {request.status.toLowerCase()}.</p>}
          {request.responseNote && <p className="removal-dialog-text">Response note: {request.responseNote}</p>}
          {request.status === 'Approved' && <p className="removal-dialog-text">Approved replacement slot: {formatSlot(request.approvedReplacementSlot)}</p>}
        </Block>}
      </>}
    </div>
    <div className="modal-actions">
      <button type="button" className="secondary" onClick={onClose}>Close</button>
    </div>
  </Modal>;
}
