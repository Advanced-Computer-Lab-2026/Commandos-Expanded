import { Clock, GraduationCap, Mail, UserCheck } from 'lucide-react';
import StatusBadge from '../layout/StatusBadge';
import { Link } from 'react-router-dom';
import { ROLE_NAV } from '../layout/navigationConfig';
import './compact-profile.css';

const initialsOf = name => (name || 'User').split(/\s+/).filter(Boolean).map(part => part[0].toUpperCase()).slice(0, 2).join('');
const STAFF_ROLES = ['Advisor', 'Coordinator', 'Administrator'];

function Card({ icon: Icon, title, wide = false, children }) {
  return <section className={`profile-card${wide ? ' is-wide' : ''}`}><h3><Icon size={15} aria-hidden="true" />{title}</h3>{children}</section>;
}
function Stat({ label, value, empty, total = false }) {
  const missing = value == null;
  return <div className={total ? 'is-total' : undefined}><dd className={missing ? 'is-missing' : undefined}>{missing ? empty : <>{value}<small>hours</small></>}</dd><dt>{label}</dt></div>;
}
function Facts({ items }) {
  return <dl className="profile-facts">{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl>;
}

export default function UserProfileCard({ profile }) {
  if (!profile) return null;
  const isStudent = ['Normal Student', 'Advising Student'].includes(profile.role);
  const advisor = profile.assignedAdvisor;
  const workspaceLinks = (ROLE_NAV[profile.role] || []).flatMap(group => group.items).slice(0, 3);
  return <section className="profile-view profile-compact" aria-label="Profile details">
    <header className="profile-hero">
      <span className="profile-avatar" aria-hidden="true">{initialsOf(profile.fullName)}</span>
      <div className="profile-hero-text">
        <h2>{profile.fullName}</h2>
        <p><Mail size={14} aria-hidden="true" />{profile.email}</p>
      </div>
      <div className="profile-hero-pills">
        <span className={`profile-pill${STAFF_ROLES.includes(profile.role) ? ' is-role-staff' : ''}`}>{profile.role}</span>
        <span className={`profile-pill ${profile.isActive ? 'is-active' : 'is-inactive'}`}>{profile.isActive ? 'Active' : 'Inactive'}</span>
      </div>
    </header>
    <div className="profile-hero profile-workspace-context"><nav aria-label="Profile workspace links">{workspaceLinks.map(([label, path]) => <Link key={path} to={path}>{label}</Link>)}</nav></div>

    {isStudent && <div className="profile-grid">
      <Card icon={GraduationCap} title="Academic details" wide>
        <Facts items={[
          ['Student ID', profile.studentId],
          ...(profile.studentType && profile.studentType !== profile.role ? [['Student type', profile.studentType]] : []),
          ['Faculty / major', `${profile.faculty || '—'} / ${profile.major || '—'}`],
          ['Current semester', profile.currentSemester ? `Semester ${profile.currentSemester}` : '—'],
          ['Academic standing', <StatusBadge key="standing">{profile.academicStanding}</StatusBadge>],
          ['Schedule status', <StatusBadge key="schedule">{profile.scheduleStatus}</StatusBadge>],
        ]} />
      </Card>

      {profile.role === 'Advising Student' && <Card icon={Clock} title="Advising hours" wide>
        <dl className="profile-stats">
          <Stat label="Standard allowance" value={profile.standardAllowance} empty="Not recorded" />
          <Stat label="Assumed ordinary-course hours" value={profile.plannedOrdinaryHours} empty="Not set" />
          <Stat label="Assumed total hours" value={profile.plannedSemesterLoad} empty="Not set" total />
        </dl>
      </Card>}

      {isStudent && <Card icon={UserCheck} title="Assigned academic advisor" wide>
        {advisor
          ? <div className="profile-advisor"><span className="profile-advisor-avatar" aria-hidden="true">{initialsOf(advisor.fullName)}</span><div><strong>{advisor.fullName}</strong><a href={`mailto:${advisor.email}`}>{advisor.email}</a></div></div>
          : <p className="profile-empty">No advisor assigned</p>}
      </Card>}
    </div>}
  </section>;
}
