import ActionMenu from '../layout/ActionMenu';
import { useSearchParams } from 'react-router-dom';
export default function OfferingTable({ offerings, busy, onView, onEdit, onDelete, onToggle }) {
  const [query,setQuery] = useSearchParams();
  const page = Math.max(1,Number(query.get('offeringPage')) || 1);
  const setPage = value => setQuery({...Object.fromEntries(query),offeringPage:String(value)},{replace:true});
  const pages = Math.max(1, Math.ceil(offerings.length / 15));
  const currentPage = Math.min(page, pages);
  return <><div className="table-scroll offering-list-scroll"><table className="offering-list">
    <caption className="sr-only">Course offerings in the selected term</caption>
    <thead><tr><th scope="col">Course</th><th scope="col">Term</th><th scope="col">Instructors</th><th scope="col">Slots</th><th scope="col">Publication</th><th scope="col">Actions</th></tr></thead>
    <tbody>{offerings.slice((currentPage - 1) * 15, currentPage * 15).map(offering => <tr key={offering._id}>
      <td data-label="Course"><button type="button" className="text-button offering-course-link" onClick={() => onView(offering)}><strong>{offering.course?.code}</strong><span>{offering.course?.name}</span></button></td>
      <td data-label="Term">{offering.term?.name || offering.season}<small>{offering.academicYear}</small></td>
      <td data-label="Instructors">{(offering.assignedInstructors || []).map(instructor => instructor.fullName || instructor.name || instructor).join(', ') || 'None assigned'}</td>
      <td data-label="Slots">{offering.slots?.length || 0}</td>
      <td data-label="Publication"><span className={offering.isPublished ? 'published' : 'unpublished'}>{offering.isPublished ? 'Published' : 'Unpublished'}</span></td>
      <td data-label="Actions"><div className="offering-row-actions"><button type="button" className="text-button" disabled={busy} onClick={() => onEdit(offering)} aria-label={`Edit ${offering.course?.code} offering`}>Edit</button>
        <ActionMenu label="Actions" accessibleLabel={`Actions for ${offering.course?.code} offering ${offering._id}`}><button type="button" className="text-button" onClick={() => onView(offering)}>Details & slots</button><button type="button" className="text-button" disabled={busy} onClick={() => onToggle(offering._id)}>{offering.isPublished ? 'Unpublish' : 'Publish'}</button><button type="button" className="text-button danger-text" disabled={busy || offering.slots?.some(slot => slot.assignedStudentCount > 0)} onClick={() => onDelete(offering)}>Delete offering</button></ActionMenu></div></td>
    </tr>)}</tbody>
  </table></div><nav className="offering-pagination" aria-label="Offering list pagination"><span>{offerings.length} offerings · Page {currentPage} of {pages}</span><div><button type="button" className="text-button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Previous</button><button type="button" className="text-button" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>Next</button></div></nav></>;
}
