import { BookOpen } from 'lucide-react';
import ClickableTableRow from '../common/ClickableTableRow';
import PageNumbers from '../common/PageNumbers';
import { useSearchParams } from 'react-router-dom';
export default function OfferingTable({ offerings, busy, onView, onEdit, onDelete, onToggle }) {
  const [query,setQuery] = useSearchParams();
  const page = Math.max(1,Number(query.get('offeringPage')) || 1);
  const setPage = value => setQuery({...Object.fromEntries(query),offeringPage:String(value)},{replace:true});
  const pages = Math.max(1, Math.ceil(offerings.length / 15));
  const currentPage = Math.min(page, pages);
  return <><div className="table-scroll offering-list-scroll"><table className="offering-list offering-summary-table">
    <caption className="sr-only">Course offerings in the selected term</caption>
    <thead><tr><th scope="col">Course</th><th scope="col">Term</th><th scope="col">Publication</th><th scope="col">Actions</th></tr></thead>
    <tbody>{offerings.slice((currentPage - 1) * 15, currentPage * 15).map((offering, index) => <ClickableTableRow key={offering._id} label={`View details for ${offering.course?.code} offering`} onOpen={() => onView(offering)} style={{ '--row-index': index }}>
      <td data-label="Course"><button type="button" className="text-button offering-course-link" onClick={() => onView(offering)}><span className="term-avatar" aria-hidden="true"><BookOpen size={15} /></span><span className="offering-course-text"><strong>{offering.course?.code}</strong><span>{offering.course?.name}</span></span></button></td>
      <td data-label="Term">{offering.term?.name || offering.season}<small>{offering.academicYear}</small></td>
      <td data-label="Publication"><span className={`offering-state-pill ${offering.isPublished ? 'is-published' : 'is-draft'}`}>{offering.isPublished ? 'Published' : 'Unpublished'}</span></td>
      <td data-label="Actions"><div className="offering-row-actions"><button type="button" className="row-action-button" disabled={busy} onClick={() => onEdit(offering)} aria-label={`Edit ${offering.course?.code} offering`}>Edit</button>
        <button type="button" className="row-action-button" disabled={busy} onClick={() => onToggle(offering._id)}>{offering.isPublished ? 'Unpublish' : 'Publish'}</button>
        <button type="button" className="row-action-button is-danger" disabled={busy || offering.slots?.some(slot => slot.assignedStudentCount > 0)} onClick={() => onDelete(offering)}>Delete offering</button>
        </div></td>
    </ClickableTableRow>)}</tbody>
  </table></div><PageNumbers page={currentPage} total={offerings.length} limit={15} noun="offerings" onPage={setPage} /></>;
}
