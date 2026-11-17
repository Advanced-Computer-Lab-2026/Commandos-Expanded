import RefreshButton from '../../components/layout/RefreshButton';
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import PortalState from '../../components/layout/PortalState';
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

  if (loading) return <PortalState tone="loading" title="Loading advising workspace" />;
  if (dbError || !profile) return <PortalState tone="error" title="Workspace could not be loaded" description="Your profile is temporarily unavailable." actionLabel="Try again" onAction={reload} />;
  return <div className="advisor-overview">
    <div className="page-heading"><div><p className="eyebrow">ACADEMIC ADVISING</p><h1>Advising workspace</h1><p>{profile.fullName}{(profile.department || profile.faculty) ? ` · ${profile.department || profile.faculty}` : ''}</p></div><RefreshButton label="Refresh" onClick={reload} /></div>
    <section aria-labelledby="advisor-start-title"><h2 id="advisor-start-title">Start with a student</h2>
      <p className="academic-workspace-description">Find an advising record to select courses, review academic progress or prepare a schedule.</p>
      <Link className="academic-workspace-link" to="/advisor/advising-students"><strong>Advising students</strong><span>Search the roster and open a student record</span><span aria-hidden="true">→</span></Link>
      <Link className="academic-workspace-link" to="/advisor/student-schedules"><strong>Student schedules</strong><span>Compare available drafts and published timetables</span><span aria-hidden="true">→</span></Link>
    </section>
    <section aria-labelledby="advisor-decisions-title"><h2 id="advisor-decisions-title">Review and planning</h2>
      <Link className="academic-workspace-link" to="/advisor/slot-changes"><strong>Slot-change requests</strong><span>Review requests and their current decisions</span><span aria-hidden="true">→</span></Link>
      <Link className="academic-workspace-link" to="/advisor/graduation-plans/drafts"><strong>Graduation plans</strong><span>Build and maintain students’ academic plans</span><span aria-hidden="true">→</span></Link>
    </section>
    <p className="academic-workspace-description">Contact details and office hours are in <Link to="/advisor/profile">your profile</Link>.</p>
  </div>;
}
export default AdvisorDashboard;
