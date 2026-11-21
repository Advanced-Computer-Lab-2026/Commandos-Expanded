import TableDetailRow from '../layout/TableDetailRow';
import { formatDateTime } from '../../utils/presentation';
import { useWorkspaceRefresh } from '../layout/useWorkspaceRefresh';
import ResourceState from '../admin/ResourceState';
import { useAdvisingResource } from './useAdvisingResource';
export default function DraftContext({ studentId, termId }) {
  const resource = useAdvisingResource(`/advising/students/${encodeURIComponent(studentId)}/draft-context?termId=${encodeURIComponent(termId)}`);
  useWorkspaceRefresh(resource.reload);
  const schedule = resource.data?.schedule;
  return <section className="data-card" aria-label="Persisted advising schedule context">
    <div className="advising-actions"><h2>Advising schedule context</h2></div>
    <ResourceState {...resource} retry={resource.reload} />
    {resource.data && (!schedule ? <p>No advising schedule is stored for this term. Submitted preferences remain available below and do not require a draft.</p> : <>
      <p>{schedule.status} · Version {schedule.version} · Updated {formatDateTime(schedule.updatedAt)}</p>
      <p>Registered hours: {schedule.totalRegisteredHours} / Allowed: {schedule.allowedCreditHours}</p>
      {!schedule.selectedCourses.length ? <p>No courses selected in the stored schedule.</p> : <div className="table-scroll"><table><thead><tr><th>Course</th><th>Name</th><th>Credit hours</th></tr></thead><tbody>{schedule.selectedCourses.map((row, i) => <TableDetailRow key={row._id || i}><td>{row.courseCode || row.course?.code || 'Not recorded'}</td><td>{row.courseName || row.course?.name || 'Not recorded'}</td><td>{row.creditHours ?? row.course?.creditHours ?? 'Not recorded'}</td></TableDetailRow>)}</tbody></table></div>}
      <p className="muted">Use the student's preferences when creating or updating the draft, while preserving all academic and scheduling rules.</p>
    </>)}
  </section>;
}
