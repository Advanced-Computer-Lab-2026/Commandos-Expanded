import DetailTabs from '../../components/layout/DetailTabs';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../context/authSession';
import { viewStudentSchedule } from '../../api/viewStudentScheduleApi';
import TimetableGrid from '../../components/schedule/TimetableGrid';
import PageHeader, { ReturnLink } from '../../components/layout/PageHeader';
import RefreshButton from '../../components/layout/RefreshButton';
import PortalState from '../../components/layout/PortalState';
import PrintScheduleButton from '../../components/student/PrintScheduleButton';
import './studentSchedules.css';

const StudentSchedulePage = () => {
  const { user } = useAuth();
  const { id } = useParams();
  const studentId = id || user?._id;
  const [schedule, setSchedule] = useState(null);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!studentId) return;

    let cancelled = false;
    viewStudentSchedule(studentId)
      .then(data => { if (!cancelled) { setSchedule(data); setError(null); } })
      .catch(err => { if (!cancelled) setError(err.response?.data?.message || "Failed to load"); });
    return () => { cancelled = true; };
  }, [studentId, reloadKey]);

  const base = user?.role === 'Administrator' ? '/admin' : user?.role === 'Advisor' ? '/advisor' : '/coordinator';
  const header = (
    <PageHeader eyebrow="ACADEMIC SCHEDULE" title={id ? 'Student academic schedule' : 'My academic schedule'}
        description="Registered courses and time slots for the current term."
        back={id && <ReturnLink to={`${base}/${user?.role === 'Advisor' ? 'advising-students' : 'students'}/${id}`}>Return to student record</ReturnLink>}
        actions={<>
          {user?.role === 'Normal Student' && <Link className="secondary" to="/student/swap">View eligible groups for swap</Link>}
          <RefreshButton onClick={() => setReloadKey(key => key + 1)} />
        </>} />
  );
  if (error) return <div className="page-container ed-schedule-page">{header}<PortalState tone="error" title="Schedule could not be loaded" description={error} /></div>;
  if (!schedule) return <PortalState tone="loading" title="Loading schedule" />;

  return (
    <div className="page-container ed-schedule-page">
      {header}
      {!id && ['Normal Student', 'Advising Student'].includes(user?.role) &&
        <PrintScheduleButton canExport={schedule.status === 'Processed'} />}
      <p className="ed-schedule-group">Group: {schedule.studyGroup || 'See meeting details'}{schedule.tutorialNumber && ` · Tutorial/Lab: ${schedule.tutorialNumber}`}</p>
      <DetailTabs label="Schedule views" tabs={[
        { id: 'week', label: 'Weekly schedule', content: <>        <TimetableGrid
          slots={schedule.assignedSlots}
          showCourseName
          showDaysOff={['Processed', 'Ready for Student Review'].includes(schedule.status)}
        />
</> },
        ...(user?.role === 'Advising Student' && schedule.scheduleType === 'Advising' ? [{ id: 'courses', label: 'Registered courses', content: <>        <>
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
</>
</> }] : []),
      ]} />
    </div>
  );
};

export default StudentSchedulePage;
