import { useState } from 'react';
import { Link, useParams, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/authSession';
import { getStudentAcademicHistory } from '../../api/academicHistoryApi';
import { useResource } from '../../components/admin/adminHooks';
import ResourceState from '../../components/admin/ResourceState';
import { homeForRole } from '../../context/authSession';
import PortalState from '../../components/layout/PortalState';
import { ReturnLink } from '../../components/layout/PageHeader';

const loadHistory = ({ studentId }, signal) => getStudentAcademicHistory(studentId, signal).then(response => response.data);
function Courses({ title, courses, kind }) {
  return <section className="academic-history-section" id={kind} aria-label={title}>
    <h2 style={{ padding: '20px 22px', margin: 0 }}>{title}</h2>
    {courses.length === 0 ? <PortalState title={`No ${title.toLowerCase()}`} description="Course results will appear here when recorded." /> : <div className="table-scroll"><table>
      <thead><tr><th>Course code</th><th>Course name</th><th>Credit hours</th>{kind === 'completed' && <><th>Grade</th><th>Season</th></>}{kind === 'remaining' && <><th>Prerequisites</th><th>Offering season</th></>}</tr></thead>
      <tbody>{courses.map((course, index) => <tr key={course._id || course.courseCode || index}><td>{course.courseCode || '—'}</td><td>{course.courseName || '—'}</td><td>{course.creditHours ?? '—'}</td>{kind === 'completed' && <><td>{course.grade || '—'}</td><td>{course.season || '—'}</td></>}{kind === 'remaining' && <><td>{course.prerequisites.join(', ') || 'None'}</td><td>{course.offeringSeason}</td></>}</tr>)}</tbody>
    </table></div>}
  </section>;
}
export default function AcademicHistoryPage() {
  const { studentId = 'me' } = useParams();
  const { user } = useAuth();
  const { state } = useLocation();
  const [courseSection, setCourseSection] = useState('completed');
  const resource = useResource(loadHistory, { studentId });
  if (resource.loading || resource.error) return <ResourceState loading={resource.loading} error={resource.error} retry={resource.reload} />;
  const history = resource.data;
  const student = history.student;
  const fields = [['Advisor', student.advisor?.fullName || 'Unassigned'], ['Major', student.major || 'Undeclared'], ['GPA', student.gpa ?? '—'], ['Completed hours', student.completedHours], ['Current semester', student.currentSemester ?? '—']];
  return <div className="academic-history-page">
    <div style={{ marginBottom: '24px' }}>
      <ReturnLink state={state} to={studentId !== 'me' && ['Advisor','Coordinator'].includes(user.role) ? user.role === 'Advisor' ? `/advisor/advising-students/${studentId}` : `/coordinator/students/${studentId}` : homeForRole(user.role)}>Return to {studentId === 'me' ? 'workspace' : 'student record'}</ReturnLink>
    </div>
    <div className="page-heading">
      <div>
        <p className="eyebrow">STUDENT RECORDS</p>
        <h1>Academic history</h1>
        <p>{student.fullName} · {student.studentId || 'No student ID'}</p>
      </div>
    </div>
    {['Advisor', 'Coordinator'].includes(user.role) &&
      <Link className="secondary" to={`${user.role === 'Coordinator' ? '/coordinator' : '/advisor'}/students/${student.id}/transcript`}>View transcript</Link>}
    <dl className="academic-workflow-facts" aria-label="Academic summary">{fields.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <div className="academic-history-course-buttons" role="group" aria-label="History sections">
      {[['completed', 'Completed'], ['remaining', 'Remaining'], ['current', 'Current']].map(([kind, label]) =>
        <button key={kind} type="button" className={courseSection === kind ? 'primary' : 'secondary'}
          aria-pressed={courseSection === kind} aria-controls="academic-history-courses" onClick={() => setCourseSection(kind)}>{label}</button>)}
    </div>
    <div id="academic-history-courses">
      <Courses title={`${courseSection[0].toUpperCase()}${courseSection.slice(1)} courses`} courses={history[courseSection]} kind={courseSection} />
      {courseSection === 'current' && <p>{history.currentTerm ? `Current term: ${history.currentTerm}` : 'No current academic term is configured.'}</p>}
    </div>
  </div>;
}
