import { useRef, useState } from 'react';
import { markReadyForReview } from '../../api/scheduleValidationApi';
import { errorMessage } from '../../api/errorMessage';
import DraftValidationErrorsAlert from './DraftValidationErrorsAlert';

export default function MarkReadyForReviewButton({ studentId, schedule, busy = false, disabled = false, onReady }) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState(null);
  const [readyVersion, setReadyVersion] = useState(null);
  const inFlight = useRef(false);
  const editable = ['Draft', 'Reopened'].includes(schedule?.status);
  const currentFailure = failure?.version === schedule?.version ? failure : null;
  async function markReady() {
    if (inFlight.current) return;
    inFlight.current = true; setPending(true); setFailure(null);
    try {
      const result = await markReadyForReview(studentId, schedule.version);
      setReadyVersion(result.version);
      onReady?.(result);
    } catch (error) {
      setFailure({ version: schedule.version, message: errorMessage(error, 'Could not mark the schedule ready for review.'), validation: error.response?.data?.details });
    } finally { inFlight.current = false; setPending(false); }
  }
  return <div>
    <button type="button" className="primary" onClick={markReady}
      disabled={busy || disabled || pending || !editable || readyVersion !== null} aria-busy={pending}>
      {pending ? 'Validating schedule...' : 'Mark Ready for Student Review'}
    </button>
    {readyVersion !== null && <p className="success-message" role="status">Ready for Student Review. The student can view the schedule and request slot changes.</p>}
    {currentFailure && <p className="form-error" role="alert">{currentFailure.message}</p>}
    {currentFailure?.validation?.issues && <DraftValidationErrorsAlert validation={currentFailure.validation} />}
  </div>;
}
