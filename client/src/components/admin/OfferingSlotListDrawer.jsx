import { offeringMajorLabel } from '../../utils/offeringValidation';
import Modal from './Modal';
export default function OfferingSlotListDrawer({ offering, onClose, onRefresh, busy }) {
  return <Modal title={offering.course?.code + ' · ' + offering.course?.name} subtitle="Offering details and slots" onClose={onClose}>
    <div className="modal-body offering-details">
    {onRefresh && <button type="button" className="secondary" onClick={onRefresh} disabled={busy}>{busy ? 'Refreshing…' : 'Refresh assigned counts'}</button>}
    <p>Academic year: {offering.term?.academicYear || offering.academicYear} · Term: {offering.term?.season || offering.season} · {offering.isPublished ? 'Published' : 'Unpublished'}</p>
    <p>Instructors: {(offering.assignedInstructors || []).map(item => item.fullName || item.name || item).join(', ') || 'None assigned'}</p>
    <p>Eligible groups: {(offering.eligibleMajorGroups || []).map(group => offeringMajorLabel(group.major) + ' · Semester ' + group.semester).join(', ') || 'None configured'}</p>
    <div className="table-scroll"><table><caption className="sr-only">Course offering slots and capacity</caption><thead><tr>{['Type', 'Major', 'Group', 'Tutorial', 'Day', 'Start', 'End', 'Room', 'Instructor', 'Maximum', 'Assigned', 'Remaining'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{(offering.slots || []).map((slot, index) => <tr key={slot._id || index}>{[slot.componentType, offeringMajorLabel(slot.major || 'Both'), slot.groupNumber, slot.componentType === 'lecture' ? '—' : slot.tutorialNumber, slot.day, slot.startTime, slot.endTime, slot.room, slot.instructor || 'None', slot.maxCapacity, slot.assignedStudentCount || 0, slot.remainingCapacity ?? slot.maxCapacity - (slot.assignedStudentCount || 0)].map((value, i) => <td key={i}>{value}</td>)}</tr>)}</tbody></table></div>
    {!offering.slots?.length && <p>No slots configured.</p>}
    </div>
  </Modal>;
}
