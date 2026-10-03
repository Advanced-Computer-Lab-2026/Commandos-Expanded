import React, { useState, useEffect } from 'react';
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
      <div className="resource-state">
        <p>Loading advisor records from database…</p>
      </div>
    );
  }

  if (dbError || !profile) {
    return (
      <div className="resource-state" role="alert">
        <p style={{ color: '#b91c1c', fontWeight: 600, fontSize: '15px' }}>
          Cannot connect to the database. try again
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
          <p>Advising workspace and faculty roster management.</p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <Link to="/advisor/profile" className="secondary" style={{ textDecoration: 'none' }}>
            <User size={16} /> My Profile
          </Link>
          <button type="button" className="secondary" onClick={reload} title="Refresh records">
            <RefreshCw size={16} />
          </button>
        </div>
      </div>

      <div className="info-strip">
        <UserCheck size={22} />
        <div>
          <strong>Advising Account Active</strong>
          <p>
            Connected to GUC account <strong>{profile.email}</strong>. Department: {profile.department || profile.faculty || 'Engineering'}.
          </p>
        </div>
      </div>

      {/* Database Profile Details */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <div className="data-card" style={{ padding: '20px' }}>
          <small style={{ color: '#8390a4', fontWeight: 650, fontSize: '11px' }}>ROLE</small>
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#182844', marginTop: '6px' }}>{profile.role}</div>
        </div>
        <div className="data-card" style={{ padding: '20px' }}>
          <small style={{ color: '#8390a4', fontWeight: 650, fontSize: '11px' }}>DEPARTMENT / FACULTY</small>
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#182844', marginTop: '6px' }}>
            {profile.department || profile.faculty || 'Computer Science & Engineering'}
          </div>
        </div>
        <div className="data-card" style={{ padding: '20px' }}>
          <small style={{ color: '#8390a4', fontWeight: 650, fontSize: '11px' }}>ADVISING STATUS</small>
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#047857', marginTop: '6px' }}>Active Roster</div>
        </div>
      </div>

      {/* Action Card */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>
        <div className="data-card" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
            <div className="brand-icon"><Clock size={20} /></div>
            <h3 style={{ margin: 0 }}>Advisor Profile</h3>
          </div>
          <p style={{ color: '#64748b', fontSize: '13px', marginBottom: '16px' }}>
            View and manage your academic contact information, office hours, and profile settings.
          </p>
          <Link to="/advisor/profile" className="secondary" style={{ textDecoration: 'none', display: 'inline-flex' }}>
            Manage Profile
          </Link>
        </div>
      </div>
    </div>
  );
}

export default AdvisorDashboard;