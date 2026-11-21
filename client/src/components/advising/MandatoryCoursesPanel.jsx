import TableDetailRow from '../layout/TableDetailRow';
import { formatDateTime } from '../../utils/presentation';
import ResourceState from '../admin/ResourceState';
import PortalState from '../layout/PortalState';
import { useAdvisingResource } from './useAdvisingResource';
import './advising.css';

export default function MandatoryCoursesPanel({ studentId, termId }) {
  const path = `/advising/students/${encodeURIComponent(studentId)}/mandatory-candidates${termId ? `?termId=${encodeURIComponent(termId)}` : ''}`;
  const resource = useAdvisingResource(path);
  return (
    <section className="data-card mandatory-courses-content" style={{ padding: 24 }}>
      <h2 className="section-title">Failed and unattended courses</h2>
      <ResourceState {...resource} retry={resource.reload} />
      {resource.data && <>
        <p className="muted">{resource.data.term.name} · Mandatory unless an approved removal applies.</p>
        {resource.data.issues?.length > 0 && <p role="alert">Some failed or unattended results have no matching course record. Contact the coordinator to correct: {resource.data.issues.map(issue => issue.courseCode || 'Unknown course').join(', ')}.</p>}
        {!resource.data.candidates.length ? <PortalState title="No failed or unattended courses" description="There are no mandatory-course candidates in this student’s current record." /> : <div className="table-scroll"><table className="mandatory-table">
          <caption className="sr-only">Mandatory-course candidates and approved removals</caption>
          <thead><tr><th>Course</th><th>Name</th><th>Hours</th><th>Reason</th><th>Status</th></tr></thead>
          <tbody>{resource.data.candidates.map(course => <TableDetailRow key={course.id}>
            <td>{course.code}</td><td>{course.name}{course.courseMissing && <p className="muted" style={{ fontSize: '0.7rem', margin: 0 }}>Contact the coordinator to restore this course record.</p>}</td>
            <td>{course.creditHours ?? 'Unavailable'}</td><td>{course.reasons.join(', ')}</td>
            <td>{course.mandatory ? 'Mandatory' : 'Removal approved'}{course.removal && <p className="muted" style={{ fontSize: '0.7rem', margin: 0 }}>{course.removal.note || 'Approved removal'}{course.removal.reviewedAt ? ` · ${formatDateTime(course.removal.reviewedAt)}` : ''}</p>}</td>
          </TableDetailRow>)}</tbody>
        </table></div>}
      </>}
      <style>{`
        .section-title {
          font-size: 1.25rem;
          margin-bottom: 1rem;
          color: var(--text-h);
        }
        .mandatory-table {
          width: 100%;
          border-collapse: collapse;
          margin-top: 1rem;
        }
        .mandatory-table th {
          text-align: left;
          padding: 0.75rem;
          border-bottom: 2px solid var(--border);
          color: var(--text);
          opacity: 0.7;
          font-size: 0.85rem;
          text-transform: uppercase;
        }
        .mandatory-table td {
          padding: 1rem 0.75rem;
          border-bottom: 1px solid var(--border);
          color: var(--text);
        }
      `}</style>
    </section>
  );
}
