import { ChevronDown, Eye, Pencil, Trash2 } from 'lucide-react';
import ActionMenu from '../layout/ActionMenu';
import { courseTypeLabel } from './courseTypes';
export default function CourseCatalogueTable({ courses, onAction }) {
  return <div className="table-scroll"><table className="course-catalogue-table"><caption className="sr-only">Course catalogue</caption><thead><tr><th>Course</th><th>Type</th><th>Faculty / major</th><th>Credits</th><th>Semester</th><th>Season</th><th>Actions</th></tr></thead><tbody>{courses.map(course => <tr key={course._id}><td><button className="text-button" onClick={() => onAction('details', course._id)}>{course.code}</button><span className="cell-subtitle">{course.name}</span></td><td><span className={'badge ' + course.courseType}>{courseTypeLabel(course.courseType)}</span></td><td>{course.faculty}<span className="cell-subtitle">{course.major}</span></td><td>{course.creditHours}</td><td>{course.recommendedSemester ?? '—'}</td><td>{course.offeringSeason}</td><td><ActionMenu className="row-menu" popupClassName="row-menu-popup" icon={<ChevronDown size={15} aria-hidden="true" />} accessibleLabel={`Actions for ${course.code}`}>
    <button type="button" onClick={() => onAction('edit', course._id)}><Pencil size={15} aria-hidden="true" />Edit course</button>
    <button type="button" onClick={() => onAction('details', course._id)}><Eye size={15} aria-hidden="true" />View details</button>
    <button type="button" className="danger-text" onClick={() => onAction('delete', course._id)}><Trash2 size={15} aria-hidden="true" />Delete course</button>
  </ActionMenu></td></tr>)}</tbody></table></div>;
}
