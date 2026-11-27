import { useEffect, useId, useRef, useState } from 'react';
import Modal from '../admin/Modal';
import client from '../../api/axiosClient';
import { errorMessage } from '../../api/errorMessage';
import './draftScheduleWorkspace.css';

export default function ReopenScheduleModal(props) {
  const { studentId, schedule, open = true } = props;
  if (!open) return null;
  return <ReopenForm key={`${studentId}:${schedule?._id || schedule?.id}:${schedule?.version}:${schedule?.status}`} {...props} />;
}

function ReopenForm({ studentId, schedule, busy = false, disabled = false, availability, onClose, onReopened }) {
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState('');
  const [reopened, setReopened] = useState(false);
  const reasonId = useId();
  const inFlight = useRef(false), active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const available = availability?.allowed !== false && schedule?.availability?.allowed !== false;
  const canReopen = Boolean(studentId && schedule?.scheduleType !== 'Standard' && schedule?.status === 'Processed'
    && Number.isSafeInteger(schedule?.version) && schedule.version > 0 && reason.trim() && reason.trim().length <= 2000
    && available && !busy && !disabled && !pending && !reopened);

  async function reopen(event) {
    event.preventDefault();
    if (!canReopen || inFlight.current) return;
    inFlight.current = true; setPending(true); setFailure('');
    try {
      const { data } = await client.put(`/schedule-lifecycle/students/${encodeURIComponent(studentId)}/draft`,
        { action: 'reopen', expectedVersion: schedule.version, reason: reason.trim() });
      if (!active.current) return;
      setReopened(true);
      onReopened?.(data);
    } catch (error) {
      if (active.current) setFailure(errorMessage(error, 'Could not reopen the schedule.'));
    } finally {
      inFlight.current = false;
      if (active.current) setPending(false);
    }
  }

  return <Modal title="Reopen processed schedule" busy={busy || pending} onClose={onClose}>
    <form onSubmit={reopen}>
      <div className="modal-body schedule-reopen-body">
        <p>Reopening returns the schedule to Draft and hides it from the student until it is completed, validated and marked Ready for Student Review again.</p>
        <div className="schedule-reopen-reason">
          <label htmlFor={reasonId}>Reopening reason (required)</label>
          <textarea id={reasonId} data-autofocus required maxLength={2000} rows={4} value={reason}
            onChange={event => setReason(event.target.value)} disabled={busy || pending || reopened} />
        </div>
        {!available && <p className="form-error" role="alert">{availability?.reason || schedule?.availability?.reason || 'Schedule reopening is unavailable.'}</p>}
        {failure && <p className="form-error" role="alert">{failure}</p>}
        {reopened && <p className="success-message" role="status">Schedule returned to Draft. It is hidden from student review until marked ready again.</p>}
      </div>
      <footer className="modal-actions">
        <button type="button" className="secondary" disabled={busy || pending} onClick={onClose}>{reopened ? 'Close' : 'Cancel'}</button>
        <button type="submit" className="primary" disabled={!canReopen} aria-busy={pending}>{pending ? 'Reopening schedule...' : 'Reopen schedule'}</button>
      </footer>
    </form>
  </Modal>;
}
