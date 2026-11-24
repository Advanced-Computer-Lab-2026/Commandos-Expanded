import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import PortalState from '../../components/layout/PortalState';
import { getMyProfile } from '../../api/profileApi';
import { fetchAdvisorOverview } from '../../api/advisingOverviewApi';
import { formatDateTime } from '../../utils/presentation';
import './advisorOverview.css';

const roster = '/advisor/advising-students?advisorId=me';
const queue = statuses => `${roster}&${statuses.map(status => `workflowStatus=${encodeURIComponent(status)}`).join('&')}`;

export function AdvisorDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const reload = () => { setData(null); setError(false); setRevision(value => value + 1); };
  useEffect(() => {
    let active = true;
    Promise.all([getMyProfile(), fetchAdvisorOverview()]).then(([profile, overview]) => {
      if (active) setData({ profile: profile.data, ...overview });
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [revision]);

  if (error) return <PortalState tone="error" title="Overview could not be loaded" description="Your advising workspace is temporarily unavailable." actionLabel="Try again" onAction={reload} />;
  if (!data) return <PortalState tone="loading" title="Loading your overview" />;

  const metrics = [
    ['Need planning', data.counts.needsPlanning, queue(['Not Started', 'Draft', 'Reopened'])],
    ['Change requests', data.counts.changeRequests, queue(['Change Request Pending'])],
    ['Ready to process', data.counts.readyToProcess, queue(['Ready to Process'])],
  ];
  return <div className="advisor-overview">
    <header className="page-heading advisor-welcome">
      <div><h1>Welcome, {data.profile?.fullName || 'Advisor'}</h1>
        <p>{data.counts.assigned} assigned {data.counts.assigned === 1 ? 'student' : 'students'}
          {data.term && <> &middot; {data.term.name || `${data.term.season} ${data.term.academicYear}`}</>}
        </p>
        {data.term?.advisingDeadline && <p className="advisor-deadline">Advising deadline: {formatDateTime(data.term.advisingDeadline)} (Cairo)</p>}
      </div>
    </header>
    <section className="advisor-overview-metrics" aria-label="Current advising workload">
      {metrics.map(([label, count, to]) => <Link key={label} to={to}><strong>{count}</strong><span>{label}</span></Link>)}
    </section>
    <section className="advisor-overview-section" aria-labelledby="advisor-recent">
      <h2 id="advisor-recent">Recent actions</h2>
      {data.recentActions.length ? <ul className="advisor-overview-list">{data.recentActions.slice(0, 3).map(action => <li key={action._id}>
        <div className="advisor-activity-description"><strong>{action.action}</strong>
          {action.student ? <Link to={`/advisor/advising-students/${action.student._id}`}>{action.student.fullName}</Link> : <span>{action.studentId}</span>}
        </div>
        <time dateTime={action.actionDate}>{formatDateTime(action.actionDate)}</time>
      </li>)}</ul> : <p className="advisor-overview-empty">Your recorded schedule actions will appear here.</p>}
      {data.recentActions.length > 0 && <p className="advisor-activity-timezone">Times shown in Cairo.</p>}
    </section>
  </div>;
}
export default AdvisorDashboard;
