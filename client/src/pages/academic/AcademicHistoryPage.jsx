import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Link, useParams, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/authSession';
import { getStudentAcademicHistory } from '../../api/academicHistoryApi';
import { useResource } from '../../components/admin/adminHooks';
import ResourceState from '../../components/admin/ResourceState';
import { homeForRole } from '../../context/authSession';
import PortalState from '../../components/layout/PortalState';
import { ReturnLink } from '../../components/layout/PageHeader';
import RefreshButton from '../../components/layout/RefreshButton';
import './academicHistory.css';

const loadHistory = ({ studentId }, signal) => getStudentAcademicHistory(studentId, signal).then(response => response.data);
// Each section can be minimized; the heading button carries the open/closed state for assistive technology.
function Courses({ title, courses, kind, open, onToggle }) {
  const bodyId = `${kind}-courses`;
  return <section className="academic-history-section" id={kind} aria-label={title}>
    <h2 className="academic-history-heading"><button type="button" className="academic-history-toggle" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
      <span>{title}<span className="academic-history-count"> ({courses.length})</span></span>
      <ChevronDown className="academic-history-chevron" size={18} aria-hidden="true" />
    </button></h2>
    <div id={bodyId} hidden={!open}>
    {courses.length === 0 ? <PortalState title={`No ${title.toLowerCase()}`} description="Course results will appear here when recorded." /> : <div className="table-scroll"><table>
      <thead><tr><th>Course code</th><th>Course name</th><th>Credit hours</th>{kind === 'completed' && <><th>Grade</th><th>Season</th></>}{kind === 'remaining' && <><th>Prerequisites</th><th>Offering season</th></>}</tr></thead>
      <tbody>{courses.map((course, index) => <tr key={course._id || course.courseCode || index}><td>{course.courseCode || '—'}</td><td>{course.courseName || '—'}</td><td>{course.creditHours ?? '—'}</td>{kind === 'completed' && <><td>{course.grade || '—'}</td><td>{course.season || '—'}</td></>}{kind === 'remaining' && <><td>{course.prerequisites.join(', ') || 'None'}</td><td>{course.offeringSeason}</td></>}</tr>)}</tbody>
    </table></div>}
    </div>
  </section>;
}
export default function AcademicHistoryPage({ studentId: embeddedStudentId, embedded = false }) {
  const { studentId: routeStudentId } = useParams();
  const studentId = embeddedStudentId || routeStudentId || 'me';
  const { user } = useAuth();
  const { state } = useLocation();
  const resource = useResource(loadHistory, { studentId });
  // Completed courses start minimized; the other sections start open.
  const [open, setOpen] = useState({ completed: false, current: true, remaining: true });
  const toggle = kind => setOpen(previous => ({ ...previous, [kind]: !previous[kind] }));
  const reveal = kind => setOpen(previous => ({ ...previous, [kind]: true }));
  if (resource.loading || resource.error) return <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />;
  const history = resource.data;
  const student = history.student;
  const fields = [['Advisor', student.advisor?.fullName || 'Unassigned'], ['Major', student.major || 'Undeclared'], ['GPA', student.gpa ?? '—'], ['Completed hours', student.completedHours], ['Current semester', student.currentSemester ?? '—'], ['Current term', history.currentTerm || 'Not configured']];
  return <div className={`academic-history-page${embedded ? ' is-embedded' : ''}`}>
    {!embedded && <><div style={{ marginBottom: '24px' }}>
      <ReturnLink state={state} to={studentId !== 'me' && ['Advisor','Coordinator'].includes(user.role) ? user.role === 'Advisor' ? `/advisor/advising-students/${studentId}` : `/coordinator/students/${studentId}` : homeForRole(user.role)}>Return to {studentId === 'me' ? 'workspace' : 'student record'}</ReturnLink>
    </div>
    <div className="page-heading">
      <div>
        <p className="eyebrow">STUDENT RECORDS</p>
        <h1>Academic history</h1>
        <p>{student.fullName} · {student.studentId || 'No student ID'}</p>
      </div>
      <RefreshButton onClick={resource.reload} />
    </div>
    {['Advisor', 'Coordinator'].includes(user.role) &&
      <Link className="secondary" to={`${user.role === 'Coordinator' ? '/coordinator' : '/advisor'}/students/${student.id}/transcript`}>View transcript</Link>}
    </>}
    <dl className="academic-workflow-facts" aria-label="Academic summary">{fields.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {!embedded && <nav className="academic-record-navigation" aria-label="History sections"><a href="#completed" onClick={() => reveal('completed')}>Completed</a><a href="#current" onClick={() => reveal('current')}>Current courses</a><a href="#remaining" onClick={() => reveal('remaining')}>Remaining courses</a></nav>}
    <Courses title="Completed courses" courses={history.completed} kind="completed" open={open.completed} onToggle={() => toggle('completed')} />

    <Courses title="Current courses" courses={history.current} kind="current" open={open.current} onToggle={() => toggle('current')} />
    <p>{history.currentTerm ? `Current term: ${history.currentTerm}` : 'No current academic term is configured.'}</p>
    <Courses title="Remaining courses" courses={history.remaining} kind="remaining" open={open.remaining} onToggle={() => toggle('remaining')} />
  </div>;
}
