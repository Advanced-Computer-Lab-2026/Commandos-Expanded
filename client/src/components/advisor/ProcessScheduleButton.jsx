import { useEffect, useRef, useState } from 'react';
import { processDraftSchedule } from '../../api/scheduleLifecycleApi';
import { markReadyForReview } from '../../api/scheduleValidationApi';
import { errorMessage } from '../../api/errorMessage';
import Modal from '../admin/Modal';
import PortalState from '../layout/PortalState';
import ReopenScheduleModal from './ReopenScheduleModal';

export function ScheduleLifecycleControls(props) {
  const { studentId, schedule } = props;
  if (!schedule) return null;
  return <LifecycleActions key={`${studentId}:${schedule.id || schedule._id}:${schedule.version}:${schedule.status}`} {...props} />;
}

function LifecycleActions({ studentId, schedule, busy = false, disabled = false, availability, onChanged, onShowValidation }) {
  const [reopening, setReopening] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const inFlight = useRef(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const editable = ['Draft', 'Reopened'].includes(schedule.status);
  const available = availability?.allowed !== false && schedule.availability?.allowed !== false;
  const unavailableReason = availability?.reason || schedule.availability?.reason || 'Schedule actions are currently unavailable.';
  const locked = busy || disabled || !available || Boolean(pending) || feedback?.tone === 'success';
  const canProcess = !locked && Boolean(studentId) && schedule.scheduleType !== 'Standard'
    && (editable || schedule.status === 'Ready for Student Review')
    && Number.isSafeInteger(schedule.version) && schedule.version > 0;

  async function runAction(action) {
    const processing = action === 'process';
    if (inFlight.current || locked || (processing ? !canProcess : !editable)) return;
    inFlight.current = true;
    setPending(action);
    setFeedback(null);
    try {
      const transition = processing ? processDraftSchedule : markReadyForReview;
      const result = await transition(studentId, schedule.version);
      if (!active.current) return;
      setFeedback({ tone: 'success', message: processing
        ? 'Schedule processed. The student can view and download it.'
        : 'Ready for Student Review. The student can view the schedule and request slot changes.' });
      onChanged?.(result);
    } catch (error) {
      if (!active.current) return;
      const title = processing ? 'Could not process the schedule' : 'Could not mark the schedule ready';
      const issues = error.response?.data?.details?.issues || [];
      setFeedback({ tone: 'error', title, message: errorMessage(error, title + '.'), issues });
    } finally {
      inFlight.current = false;
      if (active.current) {
        setPending(null);
        setConfirming(false);
      }
    }
  }

  if (schedule.status === 'Processed') return <div>
    <button type="button" className="secondary" disabled={locked} onClick={() => setReopening(true)}>Reopen schedule</button>
    {reopening && <ReopenScheduleModal studentId={studentId} schedule={schedule} busy={busy} disabled={disabled}
      availability={availability} onClose={() => setReopening(false)}
      onReopened={result => { setReopening(false); onChanged?.(result); }} />}
  </div>;

  return <div className="schedule-lifecycle-controls">
    <div className="schedule-lifecycle-buttons">
      {editable && <button type="button" className="primary" disabled={locked}
        aria-busy={pending === 'ready'} onClick={() => runAction('ready')}>Mark Ready for Student Review</button>}
      <button type="button" className={editable ? 'secondary' : 'primary'} disabled={!canProcess}
        aria-busy={pending === 'process'} onClick={() => setConfirming(true)}>Process schedule</button>
    </div>
    {!available && <PortalState tone="error" title="Schedule actions unavailable" description={unavailableReason} />}
    {feedback?.tone === 'success' && <p className="success-message" role="status">{feedback.message}</p>}
    {feedback?.tone === 'error' && <PortalState tone="error" title={feedback.title}
      description={feedback.issues.length ? undefined : feedback.message}
      actionLabel="View validation issues" onAction={feedback.issues.length ? onShowValidation : undefined}>
      {feedback.issues.length > 0 && <ul className="schedule-lifecycle-issues">
        {feedback.issues.map((issue, index) => <li key={`${issue.code}:${index}`}>{issue.message}</li>)}
      </ul>}
    </PortalState>}
    {confirming && <Modal title="Finalize this schedule?" role="alertdialog"
      busy={pending === 'process'} onClose={() => setConfirming(false)}>
      <div className="modal-body schedule-processing-summary">
        <dl>
          <div><dt>Schedule status</dt><dd>Changes to Processed.</dd></div>
          <div><dt>Student access</dt><dd>The student can view and download the final schedule.</dd></div>
          <div><dt>Slot-change requests</dt><dd>Pending requests from before processing close.</dd></div>
        </dl>
      </div>
      <footer className="modal-actions">
        <button data-autofocus type="button" className="secondary" disabled={Boolean(pending)}
          onClick={() => setConfirming(false)}>Cancel</button>
        <button type="button" className="primary" disabled={!canProcess}
          onClick={() => runAction('process')}>{pending ? 'Processing…' : 'Process schedule'}</button>
      </footer>
    </Modal>}
  </div>;
}
