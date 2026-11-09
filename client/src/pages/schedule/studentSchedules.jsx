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
  if (error) return <div className="resource-state">{error}</div>;
  if (!schedule) return <div className="resource-state">Loading your schedule…</div>;

  return (
    <div className="page-container" style={{ padding: '24px' }}>
      <div className="page-heading">
        {id && <Link to={`${base}/students/${id}`} className="secondary">Back to student details</Link>}
        <h1>{id ? 'Student Academic Schedule' : 'My Academic Schedule'}</h1>
        <p>Registered courses and time slots for the current term.</p>
        <p>Group: {schedule.studyGroup || 'See meeting details'}{schedule.tutorialNumber && ` · Tutorial/Lab: ${schedule.tutorialNumber}`}</p>
        {user?.role === 'Normal Student' && (
          <button
            className="btn-primary"
            onClick={() => window.location.href = '/student/swap'}
            style={{ marginTop: '12px' }}
          >
            View Eligible Groups for Swap
          </button>
        )}
      </div>
      <div style={{ marginTop: '24px' }}>
        <TimetableGrid
          slots={schedule.assignedSlots}
          showCourseName={Boolean(id)}
          showDaysOff={Boolean(id && ['Processed', 'Ready for Student Review'].includes(schedule.status))}
        />
      </div>
    </div>
  );
};

export default StudentSchedulePage;
