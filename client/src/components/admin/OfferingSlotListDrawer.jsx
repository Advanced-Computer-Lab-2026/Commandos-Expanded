import { BookOpen, Clock, DoorOpen, UserRound } from 'lucide-react';
import { offeringMajorLabel } from '../../utils/offeringValidation';
import Modal from './Modal';
import { roleNote, staffOf } from './offeringStaff';

const TYPE_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };

export default function OfferingSlotListDrawer({ offering, onClose, onEdit, onToggle, onDelete, busy }) {
  const slots = offering.slots || [];
  const deletionBlocked = slots.some(slot => slot.assignedStudentCount > 0);
  const staff = staffOf(offering.assignedInstructors);
  const groups = (offering.eligibleMajorGroups || []).map(g => `${offeringMajorLabel(g.major)} · Semester ${g.semester}`).join(', ');
  return <Modal title={`${offering.course?.code} · ${offering.course?.name}`} subtitle="Offering details and slots" onClose={onClose}>
    <div className="popup-form">
      <div className="popup-hero">
        <span className="popup-hero-badge" aria-hidden="true"><BookOpen size={22} /></span>
        <div><strong>{offering.course?.code}</strong><span>{offering.course?.name}</span></div>
        <span className="popup-hero-pill">{offering.isPublished ? 'Published' : 'Unpublished'}</span>
      </div>
      <div className="popup-fields">
        <section className="popup-card"><h3>Offering details</h3>
          <dl className="popup-facts">
            <div><dt>Term</dt><dd>{offering.term?.name || offering.season}</dd></div>
            <div><dt>Academic year</dt><dd>{offering.academicYear}</dd></div>
            <div className="is-wide"><dt>Eligible groups</dt><dd>{groups || 'None configured'}</dd></div>
          </dl>
        </section>
        <section className="popup-card"><h3>Instructors</h3>
          {staff.length ? <ul className="popup-chips">{staff.map((person, index) => <li key={person.name + index}><strong>{person.name}</strong>{roleNote(person) && <span>{roleNote(person)}</span>}</li>)}</ul> : <p className="popup-empty">None assigned.</p>}
        </section>
        <section className="popup-card"><h3>Schedule slots ({slots.length})</h3>
          {slots.length ? <ul className="popup-slots">{slots.map((slot, index) => {
            const available = slot.remainingCapacity ?? slot.maxCapacity - (slot.assignedStudentCount || 0);
            return <li key={slot._id || index} className={`popup-slot popup-slot--${slot.componentType}`}>
              <div className="popup-slot-head"><strong>{TYPE_LABELS[slot.componentType] || slot.componentType} · Group {slot.groupNumber || '—'}</strong><span className="popup-slot-capacity">{available} available</span></div>
              <div className="popup-slot-lines">
                <span><Clock size={14} aria-hidden="true" />{slot.day} · {slot.startTime}–{slot.endTime}</span>
                <span><DoorOpen size={14} aria-hidden="true" />{slot.room || 'Room not set'}</span>
                <span><UserRound size={14} aria-hidden="true" />{slot.instructor || 'None assigned'}</span>
              </div>
              <small>{offeringMajorLabel(slot.major || 'Both')}{slot.componentType !== 'lecture' ? ` · Tutorial ${slot.tutorialNumber || '—'}` : ''} · {slot.assignedStudentCount || 0} assigned / {slot.maxCapacity} maximum</small>
            </li>;
          })}</ul> : <p className="popup-empty">No schedule slots yet. Edit this offering to configure its lectures, tutorials and labs.</p>}
        </section>
      </div>
      <footer className="modal-actions record-action-footer">
        <div className="record-action-footer-content">
          {deletionBlocked && <p id="offering-delete-reason" className="record-action-disabled-note">Delete is unavailable while students are assigned to a slot.</p>}
          <div className="record-action-buttons">
            <button type="button" className="record-action-button" disabled={busy} onClick={onEdit}>Edit offering</button>
            <button type="button" className="record-action-button is-filled" disabled={busy} onClick={onToggle}>{offering.isPublished ? 'Unpublish' : 'Publish'}</button>
            <button type="button" className="record-action-button is-danger" disabled={busy || deletionBlocked} aria-describedby={deletionBlocked ? 'offering-delete-reason' : undefined} onClick={onDelete}>Delete offering</button>
          </div>
        </div>
      </footer>
    </div>
  </Modal>;
}
