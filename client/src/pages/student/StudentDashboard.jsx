import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getMyProfile } from '../../api/profileApi';
import { AlertTriangle, CheckCircle2, User, RefreshCw } from 'lucide-react';

export function StudentDashboard() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const reload = () => {
    setLoading(true);
    setError(false);
    setReloadKey((k) => k + 1);
  };

  useEffect(() => {
    let cancelled = false;

    getMyProfile()
      .then((res) => {
        if (cancelled) return;
        if (res && res.data) {
          setProfile(res.data);
          setError(false);
        } else {
          setError(true);
        }
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  if (loading) {
    return (
      <div className="resource-state" role="status">
        <p>Loading your student records…</p>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="resource-state" role="alert">
        <p style={{ color: '#b91c1c', fontWeight: 600, fontSize: '15px' }}>
          Your student records could not be loaded. Please try again.
        </p>
        <button type="button" className="secondary" onClick={reload}>
          <RefreshCw size={15} /> Retry
        </button>
      </div>
    );
  }

  const isProbation = profile.academicStanding === 'Probation';

  return (
    <div>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ACADEMIC WORKSPACE</p>
          <h1>Welcome, {profile.fullName}</h1>
          <p>Your academic overview and university scheduling tools.</p>
        </div>
        <div className="page-actions">
          <Link to="/student/profile" className="secondary" style={{ textDecoration: 'none' }}>
            <User size={16} /> View Profile
          </Link>
          <button type="button" className="secondary" onClick={reload} title="Refresh records" aria-label="Refresh student records">
            <RefreshCw size={16} />
          </button>
        </div>
      </div>

      {/* Standing Banner */}
      <div
        className="info-strip"
        style={{
          borderColor: isProbation ? '#fecaca' : '#dfe9fc',
          backgroundColor: isProbation ? '#fef2f2' : '#edf4ff',
          color: isProbation ? '#991b1b' : '#345b91',
        }}
      >
        {isProbation ? <AlertTriangle size={24} color="#b91c1c" /> : <CheckCircle2 size={24} color="#047857" />}
        <div>
          <strong>Academic Standing: {profile.academicStanding || 'Good Standing'}</strong>
          <p style={{ color: isProbation ? '#7f1d1d' : '#53627a' }}>
            {isProbation
              ? 'You are on academic probation. Please coordinate with your assigned academic advisor before finalizing course registration.'
              : 'Your academic standing is in good order. You may register for your scheduled courses as per the academic calendar.'}
          </p>
        </div>
      </div>

      {/* Live Database Metrics */}
      <div className="summary-grid">
        <div className="data-card" style={{ padding: '20px' }}>
          <small style={{ color: '#596579', fontWeight: 650, fontSize: '11px' }}>STUDENT ID</small>
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#182844', marginTop: '6px' }}>
            {profile.studentId || '—'}
          </div>
        </div>
        <div className="data-card" style={{ padding: '20px' }}>
          <small style={{ color: '#596579', fontWeight: 650, fontSize: '11px' }}>MAJOR</small>
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#182844', marginTop: '6px' }}>
            {profile.major || 'Undeclared'}
          </div>
        </div>
        <div className="data-card" style={{ padding: '20px' }}>
          <small style={{ color: '#596579', fontWeight: 650, fontSize: '11px' }}>CURRENT SEMESTER</small>
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#182844', marginTop: '6px' }}>
            Semester {profile.currentSemester || '—'}
          </div>
        </div>
        <div className="data-card" style={{ padding: '20px' }}>
          <small style={{ color: '#596579', fontWeight: 650, fontSize: '11px' }}>ASSIGNED ADVISOR</small>
          <div style={{ fontSize: '18px', fontWeight: 700, color: '#182844', marginTop: '6px' }}>
            {profile.assignedAdvisor?.fullName || 'Academic Office'}
          </div>
        </div>
      </div>
      <section aria-labelledby="student-tools-title">
        <h2 id="student-tools-title" style={{ marginBottom:16 }}>Scheduling tools</h2>
        <div className="quick-links">
          <article className="data-card quick-link-card"><h3>Registered courses</h3><p>Review your courses, credit hours and assigned lecture, tutorial and lab details.</p><Link className="secondary" to="/student/registered-courses">View registered courses</Link></article>
          <article className="data-card quick-link-card"><h3>My schedule</h3><p>Open your current-term timetable and meeting details.</p><Link className="secondary" to="/student/schedule">View my schedule</Link></article>
          {profile.role === 'Advising Student' && <>
            <article className="data-card quick-link-card"><h3>Scheduling preferences</h3><p>Share your preferred days, times and groups with your advisor.</p><Link className="secondary" to="/student/preferences">View preferences</Link></article>
            <article className="data-card quick-link-card"><h3>Academic history</h3><p>Review completed, current and remaining courses.</p><Link className="secondary" to="/student/history">View academic history</Link></article>
          </>}
        </div>
      </section>
    </div>
  );
}

export default StudentDashboard;
