import ResourceState from '../admin/ResourceState';
import { useAdvisingResource } from './useAdvisingResource';
import './advising.css';

export default function MandatoryCoursesPanel({ studentId, termId }) {
  const path = `/advising/students/${encodeURIComponent(studentId)}/mandatory-candidates${termId ? `?termId=${encodeURIComponent(termId)}` : ''}`;
  const resource = useAdvisingResource(path);
  return <section className="advising-content" aria-label="Mandatory-course candidates"><div className="data-card">
    <h2 className="section-title">Failed and unattended courses</h2>
    <ResourceState {...resource} retry={resource.reload} />
    {resource.data && <>
      <p className="muted">{resource.data.term.name} · Mandatory unless an approved removal applies.</p>
      {resource.data.issues?.length > 0 && <p role="alert">Some failed or unattended results have no matching course record. Contact the coordinator to correct: {resource.data.issues.map(issue => issue.courseCode || 'Unknown course').join(', ')}.</p>}
      {!resource.data.candidates.length ? <p>No failed or unattended courses recorded.</p> : <div className="table-scroll"><table>
        <caption className="sr-only">Mandatory-course candidates and approved removals</caption>
        <thead><tr><th>Course</th><th>Name</th><th>Hours</th><th>Reason</th><th>Status</th></tr></thead>
        <tbody>{resource.data.candidates.map(course => <tr key={course.id}>
          <td><strong>{course.code}</strong></td><td>{course.name}{course.courseMissing && <span className="cell-subtitle">Contact the coordinator to restore this course record.</span>}</td>
          <td>{course.creditHours ?? 'Unavailable'}</td><td>{course.reasons.join(', ')}</td>
          <td><span className={`badge ${course.mandatory ? 'yellow' : 'green'}`}>{course.mandatory ? 'Mandatory' : 'Removal approved'}</span>
            {course.removal && <span className="cell-subtitle">{course.removal.note || 'Approved removal'}{course.removal.reviewedAt ? ` · ${new Date(course.removal.reviewedAt).toLocaleString()}` : ''}</span>}
          </td>
        </tr>)}</tbody>
      </table></div>}
    </>}
  </div></section>;
}
