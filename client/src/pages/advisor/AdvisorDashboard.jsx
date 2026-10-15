import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { UserCheck, RefreshCw, User, Clock } from 'lucide-react';
import { getMyProfile } from '../../api/profileApi';

export function AdvisorDashboard() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const reload = () => {
    setLoading(true);
    setDbError(false);
    setReloadKey((k) => k + 1);
  };

  useEffect(() => {
    let cancelled = false;

    getMyProfile()
      .then((res) => {
        if (cancelled) return;
        if (res && res.data) {
          setProfile(res.data);
          setDbError(false);
        } else {
          setDbError(true);
        }
      })
      .catch(() => {
        if (!cancelled) setDbError(true);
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
        <p>Loading your advisor records…</p>
      </div>
    );
  }

  if (dbError || !profile) {
    return (
      <div className="resource-state" role="alert">
        <p style={{ color: '#b91c1c', fontWeight: 600, fontSize: '15px' }}>
          Your advisor records could not be loaded. Please try again.
        </p>
        <button type="button" className="secondary" onClick={reload}>
          <RefreshCw size={15} /> Retry
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ACADEMIC ADVISING</p>
          <h1>Welcome, {profile.fullName}</h1>
          <p>Student advising, academic records and schedules.</p>
        </div>
        <div className="page-actions">
          <Link to="/advisor/profile" className="secondary" style={{ textDecoration: 'none' }}>
            <User size={16} /> My Profile
          </Link>
          <button type="button" className="secondary" onClick={reload} title="Refresh records" aria-label="Refresh advisor records">
            <RefreshCw size={16} />
          </button>
        </div>
      </div>

      <div className="info-strip">
        <UserCheck size={22} />
        <div>
          <strong>Advising Account Active</strong>
          <p>
            Connected to GUC account <strong>{profile.email}</strong>. Department: {profile.department || profile.faculty || 'Not recorded'}.
          </p>
        </div>
      </div>

      {/* Database Profile Details */}
      <div className="summary-grid">
        <div className="data-card" style={{ padding: '20px' }}>
          <small style={{ color: '#596579', fontWeight: 650, fontSize: '11px' }}>ROLE</small>
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#182844', marginTop: '6px' }}>{profile.role}</div>
        </div>
        <div className="data-card" style={{ padding: '20px' }}>
          <small style={{ color: '#596579', fontWeight: 650, fontSize: '11px' }}>DEPARTMENT / FACULTY</small>
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#182844', marginTop: '6px' }}>
            {profile.department || profile.faculty || 'Not recorded'}
          </div>
        </div>
        <div className="data-card" style={{ padding: '20px' }}>
          <small style={{ color: '#596579', fontWeight: 650, fontSize: '11px' }}>ADVISING STATUS</small>
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#047857', marginTop: '6px' }}>Active Roster</div>
        </div>
      </div>

      {/* Action Card */}
      <section aria-label="Advising tools" className="quick-links">
        <article className="data-card quick-link-card"><h3>Advising students</h3><p>Search the roster and open student preferences, academic history and advising details.</p><Link className="secondary" to="/advisor/advising-students">Open advising students</Link></article>
        <article className="data-card quick-link-card"><h3>Student schedules</h3><p>View current-term timetables and course meeting details.</p><Link className="secondary" to="/advisor/student-schedules">View student schedules</Link></article>
        <div className="data-card" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
            <div className="brand-icon"><Clock size={20} /></div>
            <h3 style={{ margin: 0 }}>Advisor Profile</h3>
          </div>
          <p style={{ color: '#64748b', fontSize: '13px', marginBottom: '16px' }}>
            View your university account and recorded academic contact information.
          </p>
          <Link to="/advisor/profile" className="secondary" style={{ textDecoration: 'none', display: 'inline-flex' }}>
            View profile
          </Link>
        </div>
      </section>
    </div>
  );
}

export default AdvisorDashboard;
