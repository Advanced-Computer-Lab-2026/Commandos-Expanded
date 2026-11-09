import { Link, useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/authSession';
import { getStudentAcademicHistory } from '../../api/academicHistoryApi';
import { useResource } from '../../components/admin/adminHooks';
import ResourceState from '../../components/admin/ResourceState';
import { ArrowLeft } from 'lucide-react';

const loadHistory = ({ studentId }, signal) => getStudentAcademicHistory(studentId, signal).then(response => response.data);
function Courses({ title, courses, kind }) {
  return <section className="data-card" style={{ marginTop: 24 }} aria-label={title}>
    <h2 style={{ padding: '20px 22px', margin: 0 }}>{title}</h2>
    {courses.length === 0 ? <p style={{ padding: '0 22px 20px' }}>No {title.toLowerCase()} recorded.</p> : <div className="table-scroll"><table>
      <thead><tr><th>Course code</th><th>Course name</th><th>Credit hours</th>{kind === 'completed' && <><th>Grade</th><th>Season</th></>}{kind === 'remaining' && <><th>Prerequisites</th><th>Offering season</th></>}</tr></thead>
      <tbody>{courses.map((course, index) => <tr key={course._id || course.courseCode || index}><td>{course.courseCode || '—'}</td><td>{course.courseName || '—'}</td><td>{course.creditHours ?? '—'}</td>{kind === 'completed' && <><td>{course.grade || '—'}</td><td>{course.season || '—'}</td></>}{kind === 'remaining' && <><td>{course.prerequisites.join(', ') || 'None'}</td><td>{course.offeringSeason}</td></>}</tr>)}</tbody>
    </table></div>}
  </section>;
}
export default function AcademicHistoryPage() {
  const { studentId = 'me' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const resource = useResource(loadHistory, { studentId });
  if (resource.loading || resource.error) return <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />;
  const history = resource.data;
  const student = history.student;
  const fields = [['Advisor', student.advisor?.fullName || 'Unassigned'], ['Major', student.major || 'Undeclared'], ['GPA', student.gpa ?? '—'], ['Completed hours', student.completedHours], ['Current semester', student.currentSemester ?? '—']];
  return <div style={{ padding: '24px' }}>
    <div style={{ marginBottom: '24px' }}>
      <button
        type="button"
        className="secondary"
        onClick={() => studentId !== 'me' && ['Advisor', 'Coordinator'].includes(user.role)
          ? navigate(`${user.role === 'Coordinator' ? '/coordinator' : '/advisor'}/students/${studentId}`)
          : navigate(-1)}
        style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', cursor: 'pointer' }}
      >
        <ArrowLeft size={16} />
        {studentId !== 'me' && ['Advisor', 'Coordinator'].includes(user.role) ? 'Back to view profile' : 'Back'}
      </button>
    </div>
    <div className="page-heading">
      <div>
        <p className="eyebrow">STUDENT RECORDS</p>
        <h1>Academic history</h1>
        <p>{student.fullName} · {student.studentId || 'No student ID'}</p>
      </div>
    </div>
    <section className="student-facts" aria-label="Academic summary" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 16, marginBottom: 24 }}>{fields.map(([label, value]) => <div className="data-card student-fact" style={{ padding: 20 }} key={label}><small>{label}</small><div>{value}</div></div>)}</section>
    <Courses title="Completed courses" courses={history.completed} kind="completed" />
    {['Advisor', 'Coordinator'].includes(user.role) &&
      <Link className="secondary" to={`${user.role === 'Coordinator' ? '/coordinator' : '/advisor'}/students/${student.id}/transcript`}>View transcript / download PDF</Link>}
    <Courses title="Current courses" courses={history.current} kind="current" />
    <p>{history.currentTerm ? `Current term: ${history.currentTerm}` : 'No current academic term is configured.'}</p>
    <Courses title="Remaining courses" courses={history.remaining} kind="remaining" />
  </div>;
}
