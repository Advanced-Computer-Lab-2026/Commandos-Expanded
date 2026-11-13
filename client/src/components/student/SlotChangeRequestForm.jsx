import PortalSelect from '../common/PortalSelect';
import { useRef, useState } from 'react';
import { createSlotChangeRequest } from '../../api/studentSlotChangeApi';
import { useDeadline } from '../../hooks/useDeadline';

const componentLabels = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const slotKey = slot => `${slot.courseId}:${slot.componentType}:${slot.slotId}`;

export default function SlotChangeRequestForm({ data, onSubmitted, onPendingChange, refreshing = false }) {
  const [selection, setSelection] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(null);
  const inFlight = useRef(false);
  const closed = useDeadline(data.term?.advisingDeadline, data.availability);
  const slot = data.slots.find(item => slotKey(item) === selection);
  const disabled = closed || busy || refreshing || Boolean(submitted);

  async function submit(event) {
    event.preventDefault();
    if (inFlight.current || submitted || refreshing) return;
    if (closed) { setError('Slot-change requests are closed. Refresh to check availability.'); return; }
    if (!slot) { setError('Select one assigned slot.'); return; }
    inFlight.current = true;
    onPendingChange?.(true);
    setBusy(true);
    setError('');
    try {
      const result = await createSlotChangeRequest({ scheduleId: data.schedule.id, courseId: slot.courseId,
        componentType: slot.componentType, currentSlotId: slot.slotId, preferenceNote: note.trim() });
      setSubmitted(result.request);
      onSubmitted?.(result.request);
    } catch (failure) {
      setError(failure.response?.data?.message || 'Could not submit your request. Please try again.');
    } finally {
      inFlight.current = false;
      setBusy(false);
      onPendingChange?.(false);
    }
  }

  return <form onSubmit={submit} className="data-card" style={{ padding: 24 }} aria-busy={busy}>
    {closed && <p role="status" className="form-error">{data.availability?.reason || 'The advising deadline has passed.'}</p>}
    <fieldset disabled={disabled} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      <legend><h2>Request a change to one assigned slot</h2></legend>
      <div className="form-grid">
        <label htmlFor="slot-change-assignment">Assigned course and slot
          <PortalSelect label="Assigned course and slot" id="slot-change-assignment" required value={selection}
            onChange={event => { setSelection(event.target.value); setError(''); }}>
            <option value="">Select one assigned lecture, tutorial or lab</option>
            {data.slots.map(item => <option key={slotKey(item)} value={slotKey(item)}>
              {item.courseCode} - {item.courseName} | {componentLabels[item.componentType]} | Group {item.groupNumber} | {item.day} {item.startTime}-{item.endTime} | {item.room}
            </option>)}
          </PortalSelect>
        </label>
        {slot && <div className="info-strip">
          <strong>{slot.courseCode} - {slot.courseName}</strong>
          <p>{componentLabels[slot.componentType]} | Current group: {slot.groupNumber}</p>
          <p>{slot.day}, {slot.startTime}-{slot.endTime} | Room: {slot.room}</p>
        </div>}
        <label htmlFor="slot-change-note">Preference note (optional)
          <textarea id="slot-change-note" rows={4} maxLength={2000} value={note}
            aria-describedby="slot-change-note-help" onChange={event => setNote(event.target.value)}
            placeholder="For example: I would prefer group G14 or a slot on Monday." />
        </label>
        <p id="slot-change-note-help" className="muted">You may suggest a preferred group or day. {note.length}/2000 characters.</p>
      </div>
      <p>Your advisor or coordinator will review the request. Submitting it keeps your current assigned slot until a change is approved.</p>
      <button type="submit" className="primary" disabled={disabled || !slot}>{busy ? 'Submitting...' : 'Submit slot-change request'}</button>
    </fieldset>
    {error && <p className="form-error" role="alert">{error}</p>}
    {submitted && <div role="status" className="info-strip" style={{ marginTop: 16 }}>
      <strong>Request submitted - {submitted.status}</strong>
      <p>{slot?.courseCode} | {componentLabels[submitted.componentType]} | {submitted.currentSlot.day} {submitted.currentSlot.startTime}-{submitted.currentSlot.endTime}</p>
      {submitted.preferenceNote && <p>Preference: {submitted.preferenceNote}</p>}
      <p>Your current schedule remains assigned while the request is reviewed.</p>
      <button type="button" className="secondary" disabled={busy || refreshing || closed} onClick={() => { setSubmitted(null); setSelection(''); setNote(''); setError(''); }}>Request another slot change</button>
    </div>}
  </form>;
}
