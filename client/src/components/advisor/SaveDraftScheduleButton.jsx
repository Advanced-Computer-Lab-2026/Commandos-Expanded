import { useRef, useState } from 'react';
import { saveDraftSchedule } from '../../api/scheduleLifecycleApi';
import { errorMessage } from '../../api/errorMessage';

export default function SaveDraftScheduleButton({ studentId, schedule, busy = false, disabled = false,
  onSave, onSaved }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [savedVersion, setSavedVersion] = useState(null);
  const inFlight = useRef(false);
  const editable = ['Draft', 'Reopened'].includes(schedule?.status);

  async function save() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError('');
    setSavedVersion(null);
    try {
      const result = onSave ? await onSave()
        : await saveDraftSchedule(studentId, schedule.version);
      if (result) {
        setSavedVersion(result.schedule.version);
        onSaved?.(result);
      }
    } catch (failure) {
      setError(errorMessage(failure, 'Could not save the draft. Refresh it and try again.'));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return <div>
    <button type="button" className="primary" onClick={save}
      disabled={disabled || busy || pending || !editable} aria-busy={pending}>
      {pending ? 'Saving draft...' : 'Save Draft'}
    </button>
    {savedVersion !== null && savedVersion === schedule?.version &&
      <p className="success-message" role="status">Draft saved. You can continue editing it later.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}
