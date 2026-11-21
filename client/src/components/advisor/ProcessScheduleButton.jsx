import { useEffect, useRef, useState } from 'react';
import client from '../../api/axiosClient';
import { errorMessage } from '../../api/errorMessage';
import ReopenScheduleModal from './ReopenScheduleModal';
import MarkReadyForReviewButton from './MarkReadyForReviewButton';
import ConfirmDialog from '../layout/ConfirmDialog';

// Optional host for both actions; the advisor page can import this component
// and reload its resource after a committed transition.
export function ScheduleLifecycleControls({ onChanged, ...props }) {
  const [reopening, setReopening] = useState(false);
  if (!props.schedule) return null;
  if (props.schedule.status !== 'Processed') return <div className="schedule-lifecycle-controls">
    {['Draft', 'Reopened'].includes(props.schedule.status) && <MarkReadyForReviewButton
      key={`${props.studentId}:${props.schedule.version}:${props.schedule.status}`}
      {...props} disabled={props.disabled || props.availability?.allowed === false} onReady={onChanged} />}
    <ProcessScheduleButton {...props} onProcessed={onChanged} />
  </div>;
  return <div>
    <button type="button" className="secondary" disabled={props.busy || props.disabled || props.availability?.allowed === false}
      onClick={() => setReopening(true)}>Reopen schedule</button>
    {reopening && <ReopenScheduleModal {...props} onClose={() => setReopening(false)}
      onReopened={result => { setReopening(false); onChanged?.(result); }} />}
  </div>;
}

export default function ProcessScheduleButton(props) {
  const { studentId, schedule } = props;
  return <ProcessAction key={`${studentId}:${schedule?._id || schedule?.id}:${schedule?.version}:${schedule?.status}`} {...props} />;
}

function ProcessAction({ studentId, schedule, busy = false, disabled = false, availability, onProcessed }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState(null);
  const [processed, setProcessed] = useState(false);
  const inFlight = useRef(false), active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const available = availability?.allowed !== false && schedule?.availability?.allowed !== false;
  const canProcess = Boolean(studentId && schedule?.scheduleType !== 'Standard'
    && ['Draft', 'Reopened', 'Ready for Student Review'].includes(schedule?.status)
    && Number.isSafeInteger(schedule?.version) && schedule.version > 0
    && available && !busy && !disabled && !pending && !processed);

  async function process() {
    if (!canProcess || inFlight.current) return;
    inFlight.current = true; setPending(true); setFailure(null);
    try {
      const { data } = await client.put(`/schedule-lifecycle/students/${encodeURIComponent(studentId)}/draft`,
        { action: 'process', expectedVersion: schedule.version });
      if (!active.current) return;
      setProcessed(true);
      setConfirming(false);
      onProcessed?.(data);
    } catch (error) {
      if (active.current) setFailure({ message: errorMessage(error, 'Could not process the schedule.'), details: error.response?.data?.details });
    } finally {
      inFlight.current = false;
      if (active.current) setPending(false);
    }
  }

  return <div className="schedule-process-action">
    <p className="help">Processing finalizes this schedule. The student can view and download it, and pre-processing slot-change requests close.</p>
    <button type="button" className={schedule?.status === 'Ready for Student Review' ? 'primary' : 'secondary'} onClick={() => setConfirming(true)} disabled={!canProcess} aria-busy={pending}>
      {pending ? 'Processing schedule...' : 'Process schedule'}
    </button>
    {confirming && <ConfirmDialog title="Process this schedule?" description="This finalizes the schedule for student viewing and download and closes pre-processing slot-change requests." confirmLabel="Process schedule" onConfirm={process} onClose={() => setConfirming(false)} busy={pending}>{failure && <p className="form-error" role="alert">{failure.message}</p>}</ConfirmDialog>}
    {!available && <p className="form-error" role="alert">{availability?.reason || schedule?.availability?.reason || 'Schedule processing is unavailable.'}</p>}
    {processed && <p className="success-message" role="status">Schedule processed. The final schedule is available for student viewing and download.</p>}
    {failure && <div className="form-error" role="alert"><p>{failure.message}</p>
      {failure.details?.issues?.length > 0 && <ul>{failure.details.issues.map((issue, index) => <li key={index}>{issue.message}</li>)}</ul>}
    </div>}
  </div>;
}
