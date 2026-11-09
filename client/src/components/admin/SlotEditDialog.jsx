import Modal from './Modal';

function SlotEditDialog({ error, slot, offering, onChange, onSave, onClose }) {
  const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

  return <Modal title="Edit schedule slot" subtitle={`${offering?.course?.code || 'Course'} · ${slot.assignedStudentCount || 0} assigned students`} onClose={onClose}>
    <form onSubmit={onSave}>
      <fieldset disabled={false} className="form-grid" style={{border:0,margin:0,padding:'24px 28px',display:'grid',gridTemplateColumns:'1fr 1fr',gap:'18px',minWidth:0}}>
        <label>Slot type<select required value={slot.componentType} onChange={event => onChange({ ...slot, componentType: event.target.value })}>>
          {['lecture', 'tutorial', 'lab'].filter(type => offering?.course?.[type + 'Hours'] > 0).map(type => <option value={type} key={type}>{type[0].toUpperCase() + type.slice(1)}</option>)}
        </select></label>
        <SlotMajorSelect groups={offering?.eligibleMajorGroups} value={slot.major} onChange={major => onChange({ ...slot, major })} />
        <label>Group number<input required value={slot.groupNumber || ''} onChange={event => onChange({ ...slot, groupNumber: event.target.value })} /></label>
        {slot.componentType !== 'lecture' && <label>Tutorial Number<input required value={slot.tutorialNumber || ''} onChange={event => onChange({ ...slot, tutorialNumber: event.target.value })} /></label>
        <label>Day<select required value={slot.day} onChange={event => onChange({ ...slot, day: event.target.value })}>{[...DAYS].map(day => <option key={day}>{day}</option>)}</select></label>
        <SlotTimeSelect slot={slot} onChange={times => onChange({ ...slot, ...times })} />
        <label>Room<input required value={slot.room || ''} onChange={event => onChange({ ...slot, room: event.target.value })} /></label>
        <label>Instructor<input value={slot.instructor || ''} onChange={event => onChange({ ...slot, instructor: event.target.value })} /></label>
        <label>Maximum capacity<input required type="number" min={Math.max(1, slot.assignedStudentCount || 0)} value={slot.maxCapacity} onChange={event => onChange({ ...slot, maxCapacity: Number(event.target.value), remainingCapacity: Number(event.target.value) - (slot.assignedStudentCount || 0) })} /></label>
        <p className="help span-two">Assigned students: {slot.assignedStudentCount || 0} · Remaining capacity: {slot.maxCapacity - (slot.assignedStudentCount || 0)}</p>
      </fieldset>
      {error && <p className="form-error" style={{margin:'0 28px 20px',padding:'12px',background:'#fff0f1',color:'#a93042',border:'1px solid #f5d3da',borderRadius:'6px',fontSize:'13px'}} role="alert">{error}</p>}
      <footer className="modal-actions" style={{display:'flex',gap:'10px',justifyContent:'flex-end',padding:'18px 28px',borderTop:'1px solid #e8edf4',background:'#fbfcfe'}}><button type="button" className="secondary" onClick={onClose}>Cancel</button><button type="submit" className="primary">Save slot</button></footer>
    </form>
  </Modal>;
}

export default SlotEditDialog;