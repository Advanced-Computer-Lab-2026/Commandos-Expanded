import StatusBadge from '../layout/StatusBadge';
export default function UserProfileCard({ profile }) {
  if (!profile) return null;
  const isStudent = ['Normal Student','Advising Student'].includes(profile.role);
  const fields = [['Full name',profile.fullName],['GUC email',profile.email],['System role',profile.role]];
  if (profile.role === 'Advising Student') fields.push(
    ['Standard allowance', profile.standardAllowance == null ? 'Not recorded' : `${profile.standardAllowance} hours`],
    ['Assumed ordinary-course hours', profile.plannedOrdinaryHours == null ? 'Not set' : `${profile.plannedOrdinaryHours} hours`],
    ['Assumed total hours', profile.plannedSemesterLoad == null ? 'Not set' : `${profile.plannedSemesterLoad} hours`],
  );
  if (isStudent) fields.push(['Student ID',profile.studentId],['Student type',profile.studentType],['Faculty / major',`${profile.faculty || '—'} / ${profile.major || '—'}`],['Current semester',profile.currentSemester ? `Semester ${profile.currentSemester}` : '—'],['Academic standing',<StatusBadge key="standing">{profile.academicStanding}</StatusBadge>],['Schedule status',<StatusBadge key="schedule">{profile.scheduleStatus}</StatusBadge>],['Assigned academic advisor',profile.assignedAdvisor ? <span key="advisor">{profile.assignedAdvisor.fullName} · <a href={`mailto:${profile.assignedAdvisor.email}`}>{profile.assignedAdvisor.email}</a></span> : 'No advisor assigned']);
  return <section className="portal-profile" aria-label="Profile details">
    <header className="portal-profile-header"><span className="ed-avatar">{(profile.fullName || 'User').split(' ').map(part=>part[0]).slice(0,2).join('')}</span><div><h2>{profile.fullName}</h2><p>{profile.email}</p><div className="actions"><StatusBadge tone="neutral">{profile.role}</StatusBadge><StatusBadge>{profile.isActive ? 'Active' : 'Inactive'}</StatusBadge></div></div></header>
    <dl className="portal-profile-facts">{fields.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl>
  </section>;
}
