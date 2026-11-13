import PortalSelect from '../common/PortalSelect';
import { useEffect, useRef } from 'react';
import Modal from './Modal';
import SlotTimeSelect from './SlotTimeSelect';
import SlotMajorSelect from './SlotMajorSelect';
const DAYS = ['Saturday','Sunday','Monday','Tuesday','Wednesday','Thursday','Friday'];

export default function SlotEditDialog({ moving, original, error, slot, offering, onChange, onSave, onClose }) {
  const errorRef = useRef(null);
  useEffect(()=>{if(error)errorRef.current?.focus();},[error]);
  return <Modal title={moving ? "Review session move" : "Edit schedule slot"} subtitle={`${offering?.course?.code || 'Course'} · assigned students: ${slot.assignedStudentCount || 0}`} onClose={onClose}>
    {moving && <p className="portal-record-body">Original: {original.day} {original.startTime}–{original.endTime}. Proposed: {slot.day} {slot.startTime}–{slot.endTime}. Changing periods proposes the institutional timing shown below; applying this only changes your local draft.</p>}
    <form onSubmit={onSave}>
      <fieldset disabled={false} className="form-grid">
        <label>Slot type<PortalSelect label="Slot type" required value={slot.componentType} onChange={event => onChange({ ...slot, componentType: event.target.value })}>
          {['lecture', 'tutorial', 'lab'].filter(type => offering?.course?.[type + 'Hours'] > 0).map(type => <option value={type} key={type}>{type[0].toUpperCase() + type.slice(1)}</option>)}
        </PortalSelect></label>
        <SlotMajorSelect groups={offering?.eligibleMajorGroups} value={slot.major} onChange={major => onChange({ ...slot, major })} />
        <label>Group number<input required value={slot.groupNumber || ''} onChange={event => onChange({ ...slot, groupNumber: event.target.value })} /></label>
        {slot.componentType !== 'lecture' && <label>Tutorial Number<input required value={slot.tutorialNumber || ''} onChange={event => onChange({ ...slot, tutorialNumber: event.target.value })} /></label>}
        <label>Day<PortalSelect label="Day" required value={slot.day} onChange={event => onChange({ ...slot, day: event.target.value })}>{[...DAYS].map(day => <option key={day}>{day}</option>)}</PortalSelect></label>
        <SlotTimeSelect slot={slot} onChange={times => onChange({ ...slot, ...times })} />
        {slot.componentType === 'lab' && <>
          <label>Exact start<input type="time" required value={slot.startTime} onChange={event => onChange({...slot,startTime:event.target.value})} /></label>
          <label>Exact end<input type="time" required value={slot.endTime} onChange={event => onChange({...slot,endTime:event.target.value})} /></label>
        </>}
        <label>Room<input required value={slot.room || ''} onChange={event => onChange({ ...slot, room: event.target.value })} /></label>
        <label>Instructor<input value={slot.instructor || ''} onChange={event => onChange({ ...slot, instructor: event.target.value })} /></label>
        <label>Maximum capacity<input required type="number" min={Math.max(1, slot.assignedStudentCount || 0)} value={slot.maxCapacity} onChange={event => onChange({ ...slot, maxCapacity: Number(event.target.value), remainingCapacity: Number(event.target.value) - (slot.assignedStudentCount || 0) })} /></label>
        <p className="help span-two">Assigned students: {slot.assignedStudentCount || 0} · Remaining capacity: {slot.maxCapacity - (slot.assignedStudentCount || 0)}</p>
      </fieldset>
      {error && <p ref={errorRef} tabIndex={-1} className="form-error" role="alert">{error}</p>}
      <footer className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Cancel</button><button type="submit" className="primary">{moving ? 'Apply reviewed move to draft' : 'Apply to draft'}</button></footer>
    </form>
  </Modal>;
}
