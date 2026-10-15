import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../context/authSession';
import { viewStudentSchedule } from '../../api/viewStudentScheduleApi';
import TimetableGrid from '../../components/schedule/TimetableGrid';

const StudentSchedulePage = () => {
  const { user } = useAuth();
  const { id } = useParams();
  const studentId = id || user?._id;
  const [schedule, setSchedule] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!studentId) return;

    let cancelled = false;
    viewStudentSchedule(studentId)
      .then(data => { if (!cancelled) setSchedule(data); })
      .catch(err => { if (!cancelled) setError(err.response?.data?.message || "Failed to load"); });
    return () => { cancelled = true; };
  }, [studentId]);

  const base = user?.role === 'Administrator' ? '/admin' : user?.role === 'Advisor' ? '/advisor' : '/coordinator';

  return (
    <div className="page-container">
      <Link to={id ? `${base}/students/${id}` : '/student/dashboard'} className="secondary page-return">{id ? 'Back to student details' : 'Back to dashboard'}</Link>
      <div className="page-heading">
        <div>
        <p className="eyebrow">ACADEMIC SCHEDULE</p>
        <h1>{id ? 'Student academic schedule' : 'My academic schedule'}</h1>
        <p>Registered courses and time slots for the current term.</p>
        {schedule && <p>Group: {schedule.studyGroup || 'See meeting details'}{schedule.tutorialNumber && ` · Tutorial/Lab: ${schedule.tutorialNumber}`}</p>}
        </div>
        {schedule && user?.role === 'Normal Student' && (
          <Link className="primary" to="/student/swap">Preview eligible groups</Link>
        )}
      </div>
      {error ? <div className="resource-state state-card" role="alert"><h2>Schedule unavailable</h2><p>{error}</p><p>Return to your workspace to review the available student records.</p></div>
        : !schedule ? <div className="resource-state state-card" role="status">Loading your schedule…</div>
        : <div style={{ marginTop: '24px' }}>
        <TimetableGrid
          slots={schedule.assignedSlots}
          showCourseName={Boolean(id)}
          showDaysOff={Boolean(id && ['Processed', 'Ready for Student Review'].includes(schedule.status))}
        />
      </div>}
    </div>
  );
};

export default StudentSchedulePage;
