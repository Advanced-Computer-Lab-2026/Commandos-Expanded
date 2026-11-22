import { BookOpen, ChevronDown } from 'lucide-react';
import PageNumbers from '../common/PageNumbers';
import { initialsOf, roleNote, staffOf } from './offeringStaff';
import { useSearchParams } from 'react-router-dom';
import { openTableRow } from '../../utils/tableRowAction';
function InstructorCell({ instructors, courseCode }) {
  const [lead, ...rest] = staffOf(instructors);
  if (!lead) return <span className="muted">None assigned</span>;
  const leadLine = <><span className="staff-avatar" aria-hidden="true">{initialsOf(lead.name)}</span><span className="offering-staff-name"><span>{lead.name}</span>{roleNote(lead) && <small>{roleNote(lead)}</small>}</span></>;
  if (!rest.length) return <div className="offering-staff-lead">{leadLine}</div>;
  return <details className="offering-staff">
    <summary aria-label={`${lead.name} and ${rest.length} more staff for ${courseCode}`}>{leadLine}<span className="offering-staff-count">+{rest.length}</span><ChevronDown className="offering-staff-chevron" size={14} aria-hidden="true" /></summary>
    <ul className="offering-staff-list">{rest.map((person, index) => <li key={person.name + index}><span className="staff-avatar" aria-hidden="true">{initialsOf(person.name)}</span><span className="offering-staff-name"><span>{person.name}</span>{roleNote(person) && <small>{roleNote(person)}</small>}</span></li>)}</ul>
  </details>;
}
export default function OfferingTable({ offerings, onView }) {
  const [query,setQuery] = useSearchParams();
  const page = Math.max(1,Number(query.get('offeringPage')) || 1);
  const setPage = value => setQuery({...Object.fromEntries(query),offeringPage:String(value)},{replace:true});
  const pages = Math.max(1, Math.ceil(offerings.length / 15));
  const currentPage = Math.min(page, pages);
  return <><div className="table-scroll offering-list-scroll"><table className="offering-list">
    <caption className="sr-only">Course offerings in the selected term</caption>
    <thead><tr><th scope="col">Course</th><th scope="col">Term</th><th scope="col">Instructors</th><th scope="col">Slots</th><th scope="col">Publication</th></tr></thead>
    <tbody>{offerings.slice((currentPage - 1) * 15, currentPage * 15).map((offering, index) => <tr key={offering._id} className="table-row-openable" style={{ '--row-index': index }} onClick={event => openTableRow(event, () => onView(offering))}>
      <td data-label="Course"><button type="button" className="text-button offering-course-link" onClick={() => onView(offering)}><span className="term-avatar" aria-hidden="true"><BookOpen size={15} /></span><span className="offering-course-text"><strong>{offering.course?.code}</strong><span>{offering.course?.name}</span></span></button></td>
      <td data-label="Term">{offering.term?.name || offering.season}<small>{offering.academicYear}</small></td>
      <td data-label="Instructors"><InstructorCell instructors={offering.assignedInstructors} courseCode={offering.course?.code} /></td>
      <td data-label="Slots"><span className="offering-slot-count">{offering.slots?.length || 0}</span></td>
      <td data-label="Publication"><span className={`offering-state-pill ${offering.isPublished ? 'is-published' : 'is-draft'}`}>{offering.isPublished ? 'Published' : 'Unpublished'}</span></td>
    </tr>)}</tbody>
  </table></div><PageNumbers page={currentPage} total={offerings.length} limit={15} noun="offerings" onPage={setPage} /></>;
}
