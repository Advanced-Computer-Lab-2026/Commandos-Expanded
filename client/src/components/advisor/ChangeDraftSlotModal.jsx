import { useRef, useState } from 'react';
import { changeDraftSlot, getBachelorProjectContext, getDraftCourseSlots } from '../../api/bachelorProjectApi';
import { errorMessage } from '../../api/errorMessage';
import { slotsOverlap } from '../../utils/offeringConflicts';
import { useResource } from '../admin/adminHooks';
import Modal from '../admin/Modal';
import ResourceState from '../admin/ResourceState';

const getOptions = ({ studentId, courseId }, signal) => getDraftCourseSlots(studentId, courseId, signal);
const assignedId = slot => slot._id || slot.slotId;

function meetingLabel(slot) {
  const subgroup = slot.componentType === 'lecture' || !slot.tutorialNumber ? '' : ` · ${slot.componentType} ${slot.tutorialNumber}`;
  return `Group ${slot.groupNumber}${subgroup} · ${slot.day} ${slot.startTime}–${slot.endTime}`;
}

export default function ChangeDraftSlotModal({ studentId, schedule, original, disabled, onClose, onUpdated }) {
  const [selection, setSelection] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const current = schedule.assignedSlots.find(slot => assignedId(slot) === assignedId(original));
  const options = useResource(getOptions, { studentId, courseId: original.course, version: schedule.version });
  const alternatives = current ? (options.data?.slots || [])
    .filter(slot => slot.componentType === current.componentType && slot.courseOfferingId === current.courseOffering
      && slot.id !== current.slotId && !slot.isAssigned)
    .map(slot => {
      const clash = schedule.assignedSlots.find(other => assignedId(other) !== assignedId(current) && slotsOverlap(other, slot));
      const blocked = slot.remainingCapacity <= 0 ? 'Full' : clash ? `Clashes with ${clash.courseCode || 'another assigned slot'}` : '';
      return { slot, blocked };
    }) : [];
  const selected = alternatives.find(({ slot }) => slot.id === selection);

  async function submit(event) {
    event.preventDefault();
    if (disabled || inFlight.current || options.loading || !current || !selected || selected.blocked) return;
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      const updated = await changeDraftSlot(studentId, assignedId(current), selected.slot.id, schedule.version);
      onUpdated(updated, selected.slot);
      onClose();
    } catch (failure) {
      setError(errorMessage(failure, 'The slot could not be changed.'));
      try {
        onUpdated(await getBachelorProjectContext(studentId));
      } catch { /* Keep the last schedule visible if the refresh fails. */ }
      options.reload();
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return <Modal title="Change slot" subtitle={`${original.courseCode || 'Course'} · ${original.componentType}`} busy={saving} onClose={onClose}>
    <form onSubmit={submit}>
      <div className="modal-body">
        <p><strong>Current slot:</strong> {meetingLabel(current || original)}{(current || original).room ? ` · ${(current || original).room}` : ''}</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        {!current ? <p role="status">This meeting is no longer assigned. Reopen the course to view its current slots.</p>
          : <ResourceState loading={options.loading} error={options.error} retry={options.reload} />}
        {current && options.data && (alternatives.length ? <div className="table-scroll">
          <table aria-label="Replacement slots">
            <thead><tr><th scope="col">Select</th><th scope="col">Replacement slot</th><th scope="col">Availability</th></tr></thead>
            <tbody>{alternatives.map(({ slot, blocked }) => <tr key={slot.id}>
              <td><input type="radio" name="replacement-slot" aria-label={`Select ${meetingLabel(slot)}`} checked={selection === slot.id}
                disabled={saving || disabled || Boolean(blocked)} onChange={() => setSelection(slot.id)} /></td>
              <td>{meetingLabel(slot)}{slot.room && <><br />{slot.room}</>}</td>
              <td>{blocked || `${slot.remainingCapacity} ${slot.remainingCapacity === 1 ? 'seat' : 'seats'} left`}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p>No other {current.componentType} slots are published for this course.</p>)}
      </div>
      <footer className="modal-actions">
        <button type="button" className="secondary" onClick={onClose} disabled={saving}>Cancel</button>
        <button type="submit" className="primary" disabled={disabled || saving || options.loading || !selected || Boolean(selected.blocked)}>
          {saving ? 'Changing slot…' : 'Confirm change'}
        </button>
      </footer>
    </form>
  </Modal>;
}
