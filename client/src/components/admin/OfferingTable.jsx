import { offeringMajorLabel } from '../../utils/offeringValidation';
import PublishOfferingToggle from './PublishOfferingToggle';
export default function OfferingTable({ offerings, busy, onView, onEdit, onDelete, onToggle }) {
  return <div className="course-offering-summary-list">{offerings.map(offering => <div className="course-offering-summary" key={offering._id}>
    <div><strong>{offering.course?.code} · {offering.course?.name}</strong>
      <p>{offering.term?.name || [offering.academicYear, offering.season].join(' ')} · Instructors: {(offering.assignedInstructors || []).map(instructor => instructor.fullName || instructor.name || instructor).join(', ') || 'None assigned'}</p>
      <p>Eligible groups: {(offering.eligibleMajorGroups || []).map(group => offeringMajorLabel(group.major) + ' · Semester ' + group.semester).join(', ') || 'No eligibility groups configured'} · {offering.slots?.length || 0} slots</p>
      <div className="page-actions offering-summary-actions">
      <button type="button" className="secondary compact-action" onClick={() => onView(offering)}>View details and slots</button>
      <button type="button" className="secondary compact-action" disabled={busy} onClick={() => onEdit(offering)}>Edit offering</button>
      <button type="button" className="danger-outline compact-action" disabled={busy || offering.slots?.some(slot => slot.assignedStudentCount > 0)} onClick={() => onDelete(offering)}>Delete offering</button>
      </div>
    </div><div className="offering-publication-actions"><span className={'offering-publication-status ' + (offering.isPublished ? 'published' : 'unpublished')}>{offering.isPublished ? 'Published' : 'Unpublished'}</span><PublishOfferingToggle offering={offering} busy={busy} onToggle={onToggle} /></div>
  </div>)}</div>;
}
