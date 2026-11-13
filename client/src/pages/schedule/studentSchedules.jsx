import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../context/authSession';
import { viewStudentSchedule } from '../../api/viewStudentScheduleApi';
import TimetableGrid from '../../components/schedule/TimetableGrid';
import PageHeader, { ReturnLink } from '../../components/layout/PageHeader';
import PortalState from '../../components/layout/PortalState';
import { useResource } from '../../components/admin/adminHooks';
import './studentSchedules.css';

const loadSchedule = ({ studentId }) => viewStudentSchedule(studentId);

const StudentSchedulePage = () => {
  const { user } = useAuth();
  const { id } = useParams();
  const studentId = id || user?._id;
  const resource = useResource(loadSchedule, { studentId });
  const schedule = resource.data;

  const base = user?.role === 'Administrator' ? '/admin' : user?.role === 'Advisor' ? '/advisor' : '/coordinator';
  if (resource.error) return <PortalState tone="error" title="Schedule could not be loaded" description={resource.error} actionLabel="Retry" onAction={resource.reload} />;
  if (resource.loading || !schedule) return <PortalState tone="loading" title="Loading schedule" />;

  return (
    <div className="page-container ed-schedule-page">
      <PageHeader eyebrow="ACADEMIC SCHEDULE" title={id ? 'Student academic schedule' : 'My academic schedule'}
        description="Registered courses and time slots for the current term."
        back={id && <ReturnLink to={`${base}/${user?.role === 'Advisor' ? 'advising-students' : 'students'}/${id}`}>Return to student record</ReturnLink>}
        actions={user?.role === 'Normal Student' && <Link className="secondary" to="/student/swap">View eligible groups for swap</Link>} />
      <p>Group: {schedule.studyGroup || 'See meeting details'}{schedule.tutorialNumber && ` · Tutorial/Lab: ${schedule.tutorialNumber}`}</p>
      <div style={{ marginTop: '24px' }}>
        {user?.role === 'Advising Student' && schedule.scheduleType === 'Advising' && (
          <section className="data-card student-schedule-courses-card" style={{ marginBottom: 20 }} aria-labelledby="registered-schedule-courses">
            <h2 id="registered-schedule-courses">Courses in this advising schedule</h2>
            {!schedule.selectedCourses?.length ? <p>No courses are listed in this schedule yet.</p> : <div className="table-scroll"><table>
              <thead><tr><th>Course</th><th>Name</th><th>Credit hours</th></tr></thead>
              <tbody>{schedule.selectedCourses.map((course, index) => <tr key={`${course.courseCode || course.course}-${index}`}>
                <td>{course.courseCode || course.course?.code || 'Course'}</td>
                <td>{course.courseName || course.course?.name || 'Name unavailable'}</td>
                <td>{course.creditHours ?? course.course?.creditHours ?? '—'}</td>
              </tr>)}</tbody>
            </table></div>}
          </section>
        )}
        <TimetableGrid
          slots={schedule.assignedSlots}
          showCourseName
          showDaysOff={['Processed', 'Ready for Student Review'].includes(schedule.status)}
        />
      </div>
    </div>
  );
};

export default StudentSchedulePage;
