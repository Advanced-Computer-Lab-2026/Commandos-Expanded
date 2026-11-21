import { useRef, useState } from 'react';
import { removeCourseFromDraft } from '../../api/scheduleLifecycleApi';
import { errorMessage } from '../../api/errorMessage';
import ConfirmDialog from '../layout/ConfirmDialog';

export default function RemoveCourseFromDraftButton({ studentId, course, schedule, busy = false,
  disabled = false, onRemove, onRemoved }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const inFlight = useRef(false);
  if (course.isBachelorProject) return null;
  const courseId = course.courseId || course.course?._id || course.course || course.id || course._id;
  const editable = ['Draft', 'Reopened'].includes(schedule?.status);

  async function remove() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError('');
    try {
      const result = onRemove ? await onRemove(courseId)
        : await removeCourseFromDraft(studentId, courseId, schedule.version);
      if (result) { setConfirming(false); onRemoved?.(result); }
    } catch (failure) {
      setError(errorMessage(failure, 'Could not remove this course. Refresh the draft and try again.'));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return <span>
    <button type="button" className="secondary danger-text" onClick={event => { event.stopPropagation(); setConfirming(true); }}
      onKeyDown={event => event.stopPropagation()}
      disabled={disabled || busy || pending || !editable || !courseId} aria-busy={pending}
      aria-label={'Deselect ' + (course.courseCode || course.courseName || 'course') + ' from draft'}>
      {pending ? 'Deselecting...' : 'Deselect'}
    </button>
    {error && <span className="form-error" role="alert">{error}</span>}
    {confirming && <ConfirmDialog title={`Remove ${course.courseCode || 'this course'}?`} description="The course and its assigned slots will be removed from this draft schedule." confirmLabel="Remove course" destructive busy={pending || busy} onClose={() => setConfirming(false)} onConfirm={remove}>{error && <p role="alert">{error}</p>}</ConfirmDialog>}
  </span>;
}
