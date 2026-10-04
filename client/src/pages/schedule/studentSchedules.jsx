import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/authSession';
import { viewStudentSchedule } from '../../api/viewStudentScheduleApi';
import TimetableGrid from '../../components/schedule/TimetableGrid';

const StudentSchedulePage = () => {
  const { user } = useAuth();
  const [schedule, setSchedule] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!user?.id) return;

    viewStudentSchedule(user.id)
      .then(data => setSchedule(data))
      .catch(err => setError(err.response?.data?.message || "Failed to load"));
  }, [user?.id]);

  if (error) return <div className="resource-state">{error}</div>;
  if (!schedule) return <div className="resource-state">Loading your schedule…</div>;

  return (
    <div className="page-container" style={{ padding: '24px' }}>
      <div className="page-heading">
        <h1>My Academic Schedule</h1>
        <p>Your registered courses and time slots for the current term.</p>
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
        <TimetableGrid slots={schedule.assignedSlots} />
      </div>
    </div>
  );
};

export default StudentSchedulePage;