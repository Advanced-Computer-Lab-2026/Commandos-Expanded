import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import PortalState from '../../components/layout/PortalState';
import { useAuth } from '../../context/authSession';
import { getMyProfile } from '../../api/profileApi.js';

export default function ProfilePage() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const { user } = useAuth();
  const isStudent = ['Normal Student', 'Advising Student'].includes(user.role);
  const isAdvisingStudent = user.role === 'Advising Student';
  const hours = (value, fallback) => value == null ? fallback : `${value} hours`;

  const reload = () => {
    setLoading(true);
    setDbError(false);
    setReloadKey((k) => k + 1);
  };

  useEffect(() => {
    let isMounted = true;

    const fetchProfileData = async () => {
      try {
        setLoading(true);
        const res = await getMyProfile();
        if (isMounted) {
          const profileData = res?.data?.data || res?.data?.user || res?.data;
          if (profileData && (profileData.fullName || profileData.email)) {
            setProfile(profileData);
            setDbError(false);
          } else {
            setDbError(true);
          }
        }
      } catch {
        if (isMounted) {
          setDbError(true);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    fetchProfileData();

    return () => {
      isMounted = false;
    };
  }, [reloadKey]);

  return (
    <div className={`profile-page${isStudent ? ' student-account-profile' : ''}`}>
      {loading && <PortalState tone="loading" title="Loading profile details…" />}
      {dbError && !loading && <PortalState tone="error" title="Your profile could not be loaded" description="Please try again." actionLabel="Retry" onAction={reload} />}
      {!loading && !dbError && profile && (
        <section className="profile-account-information" aria-labelledby="profile-account-title">
          <h2 id="profile-account-title">Account information</h2>
          <dl>{[['Full name', profile.fullName], ['GUC email', profile.email], ['System role', profile.role], ...(isStudent ? [
            ['Account status', profile.isActive ? 'Active' : 'Inactive'], ['Student ID', profile.studentId],
            ['Student type', profile.studentType || profile.role], ['Faculty', profile.faculty], ['Major', profile.major],
            ['Current semester', profile.currentSemester], ['Academic standing', profile.academicStanding],
            ['Schedule status', profile.scheduleStatus], ['Assigned advisor', profile.assignedAdvisor?.fullName || 'Unassigned'],
            ['Advisor email', profile.assignedAdvisor?.email ? <a href={`mailto:${profile.assignedAdvisor.email}`}>{profile.assignedAdvisor.email}</a> : null],
          ] : []), ...(isAdvisingStudent ? [
            ['Standard allowance', hours(profile.standardAllowance, 'Not recorded')],
            ['Current registered hours', hours(profile.plannedOrdinaryHours, 'Not set')],
            ['Assumed total hours', hours(profile.plannedSemesterLoad, 'Not set')],
          ] : [])].map(([label, value]) =>
            <div key={label}><dt>{label}</dt><dd>{value ?? '—'}</dd></div>)}</dl>
        </section>)}
      {isAdvisingStudent && <section className="data-card"><h2>Advising meetings</h2><p>Book an appointment with your assigned Advisor or review your meeting history.</p><Link to="/student/meetings">View advising meetings</Link></section>}
    </div>
  );
}
