import { useWorkspaceRefresh } from '../layout/useWorkspaceRefresh';
import { useEffect, useState } from 'react';
import { getDraftValidation, validateDraftSchedule } from '../../api/scheduleValidationApi';
import { errorMessage } from '../../api/errorMessage';

export default function DraftValidationErrorsAlert({ studentId, schedule, busy = false, validation, compact = false }) {
  const [state, setState] = useState(null);
  const [retry, setRetry] = useState(0);
  const key = `${studentId}:${schedule?.id || schedule?._id}:${schedule?.version}:${retry}`;
  useWorkspaceRefresh(() => setRetry(value => value + 1));
  useEffect(() => {
    if (validation || !studentId || !schedule || busy || !['Draft', 'Reopened', 'Ready for Student Review'].includes(schedule.status)) return undefined;
    const controller = new AbortController();
    // Viewing checks is read-only and remains available after the deadline.
    getDraftValidation(studentId, controller.signal).then(data => {
      if (!controller.signal.aborted) setState({ key, data });
    }).catch(failure => {
      if (!controller.signal.aborted) setState({ key, error: errorMessage(failure, 'Could not check the draft schedule.') });
    });
    return () => controller.abort();
  }, [studentId, schedule, key, busy, validation]);

  async function check() {
    try {
      const data = await validateDraftSchedule(studentId, schedule.version);
      setState({ key, data });
    } catch (failure) {
      setState({ key, error: errorMessage(failure, 'Could not validate the draft schedule.') });
    }
  }
  if (!schedule && !validation) return null;
  const current = state?.key === key ? state : null;
  const data = validation || current?.data;
  return <section aria-label="Draft schedule validation" className={`info-strip${compact ? ' draft-validation-compact' : ''}`} style={{ margin: '12px 0' }}>
    {!data && !current?.error && <p role="status">Checking draft schedule rules...</p>}
    {current?.error && <p className="form-error" role="alert">{current.error}</p>}
    {current?.error && <button type="button" className="secondary" disabled={busy} onClick={() => setRetry(value => value + 1)}>Try again</button>}
    {data && (data.valid ? <p className="success-message" role="status">No blocking draft validation issues.</p>
      : <div className="form-error" role="alert"><strong>Resolve these issues before student review:</strong>
        <ul>{data.issues.map((issue, index) => <li key={`${issue.code}:${index}`}>{issue.message}</li>)}</ul>
      </div>)}
    {studentId && schedule && <div className="actions">
      {data?.permissions?.canManageSchedule !== false && <button type="button" className="secondary" disabled={busy || !data?.availability?.allowed} onClick={check}>Validate draft</button>}
    </div>}
    {data?.availability?.reason && <p role="status">{data.availability.reason}</p>}
  </section>;
}
