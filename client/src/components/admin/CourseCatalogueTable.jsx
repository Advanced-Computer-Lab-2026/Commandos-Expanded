import TableDetailRow from '../layout/TableDetailRow';
import { ChevronDown, Eye, Pencil, Trash2 } from 'lucide-react';
import ActionMenu from '../layout/ActionMenu';
import { courseTypeLabel } from './courseTypes';

export default function CourseCatalogueTable({ courses, onAction }) {
  return <div className="table-scroll"><table className="course-catalogue-table">
    <caption className="sr-only">Course catalogue with prerequisite dependencies</caption>
    <thead><tr><th>Course</th><th>Type</th><th>Faculty / major</th><th className="course-numeric">Credits</th><th className="course-numeric">Semester</th><th>Season</th><th>Prerequisites</th><th>Actions</th></tr></thead>
    <tbody>{courses.map(course => {
      const codes = [...new Set([...(course.prerequisiteCodes || []), ...(course.prerequisites || []).map(item => item?.code).filter(Boolean)])];
      const prerequisiteCount = Math.max(codes.length, course.prerequisites?.length || 0);
      const components = [['lectureHours', 'Lecture'], ['tutorialHours', 'Tutorial'], ['labHours', 'Lab']]
        .filter(([key]) => Number(course[key]) > 0).map(([key, label]) => `${label} ${course[key]}h`);
      return <TableDetailRow key={course._id}>
        <td>
          <button data-row-detail-action type="button" className="text-button course-code-link" aria-label={`View details for ${course.code}`} onClick={() => onAction('details', course._id)}>{course.code}</button>
          <span className="cell-subtitle">{course.name}</span>
          {components.length > 0 && <span className="course-contact-summary">{components.join(' · ')}</span>}
        </td>
        <td><span className={'badge ' + course.courseType}>{courseTypeLabel(course.courseType)}</span></td>
        <td>{course.faculty}<span className="cell-subtitle">{course.major}</span></td>
        <td className="course-numeric">{course.creditHours}</td>
        <td className="course-numeric">{course.recommendedSemester ?? '—'}</td>
        <td>{course.offeringSeason}</td>
        <td className="course-prerequisites">{prerequisiteCount > 0 ? <>
          <button data-row-detail-action type="button" className="text-button course-prerequisite-link" aria-label={`View ${prerequisiteCount} prerequisites for ${course.code}`} onClick={() => onAction('details', course._id)}>{prerequisiteCount} {prerequisiteCount === 1 ? 'prereq' : 'prereqs'}</button>
          {codes.length > 0 && <span className="cell-subtitle" title={codes.join(', ')}>{codes.slice(0, 2).join(', ')}{codes.length > 2 ? ` +${codes.length - 2} more` : ''}</span>}
        </> : <span className="course-no-prerequisites">None</span>}</td>
        <td><ActionMenu className="row-menu" popupClassName="row-menu-popup" icon={<ChevronDown size={15} aria-hidden="true" />} accessibleLabel={`Actions for ${course.code}`}>
          <button type="button" onClick={() => onAction('edit', course._id)}><Pencil size={15} aria-hidden="true" />Edit course</button>
          <button data-row-detail-action type="button" onClick={() => onAction('details', course._id)}><Eye size={15} aria-hidden="true" />View details</button>
          <button type="button" className="danger-text course-menu-delete" onClick={() => onAction('delete', course._id)}><Trash2 size={15} aria-hidden="true" />Delete course</button>
        </ActionMenu></td>
      </TableDetailRow>;
    })}</tbody>
  </table></div>;
}
