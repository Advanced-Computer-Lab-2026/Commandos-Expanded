import { offeringMajorLabel } from '../../utils/offeringValidation';
import Modal from './Modal';
import PortalState from '../layout/PortalState';

export default function OfferingSlotListDrawer({ offering, onClose, onRefresh, busy }) {
  const slots = offering.slots || [];
  return <Modal title={`${offering.course?.code} · ${offering.course?.name}`} subtitle="Offering details and slots" onClose={onClose}>
    <div className="portal-record-body">
      <dl className="portal-summary-list">
        <div><dt>Term</dt><dd>{offering.term?.name || offering.season} · {offering.academicYear}</dd></div>
        <div><dt>Publication</dt><dd>{offering.isPublished ? 'Published' : 'Unpublished'}</dd></div>
        <div><dt>Instructors</dt><dd>{(offering.assignedInstructors || []).map(i => i.fullName || i.name || i).join(', ') || 'None assigned'}</dd></div>
        <div><dt>Eligible groups</dt><dd>{(offering.eligibleMajorGroups || []).map(g => `${offeringMajorLabel(g.major)} · Semester ${g.semester}`).join(', ') || 'None configured'}</dd></div>
      </dl>
      <div className="portal-section-heading"><h3>Schedule slots <small>({slots.length})</small></h3>{onRefresh && <button type="button" className="text-button" disabled={busy} onClick={onRefresh}>{busy ? 'Refreshing…' : 'Refresh assigned counts'}</button>}</div>
      {slots.length ? <div className="table-scroll"><table className="offering-slot-list"><thead><tr><th scope="col">Component / group</th><th scope="col">When</th><th scope="col">Room / instructor</th><th scope="col">Capacity</th></tr></thead><tbody>{slots.map((slot, index) => <tr key={slot._id || index}>
        <td><strong>{slot.componentType} · Group {slot.groupNumber || '—'}</strong><small>{offeringMajorLabel(slot.major || 'Both')}{slot.componentType !== 'lecture' ? ` · Tutorial ${slot.tutorialNumber || '—'}` : ''}</small></td>
        <td>{slot.day}<small>{slot.startTime}–{slot.endTime}</small></td><td>{slot.room || 'Room not set'}<small>{slot.instructor || 'None assigned'}</small></td>
        <td><strong>{slot.remainingCapacity ?? slot.maxCapacity - (slot.assignedStudentCount || 0)} available</strong><small>{slot.assignedStudentCount || 0} assigned / {slot.maxCapacity} maximum</small></td>
      </tr>)}</tbody></table></div> : <PortalState title="No schedule slots" description="Edit this offering to configure its lectures, tutorials and labs." />}
    </div>
  </Modal>;
}
