import { useEffect, useState } from 'react';
import PageHeader, { ReturnLink } from '../../components/layout/PageHeader';
import PortalState from '../../components/layout/PortalState';
import { useAuth, homeForRole } from '../../context/authSession';
import { getMyProfile } from '../../api/profileApi.js';
import UserProfileCard from '../../components/profile/UserProfileCard.jsx';
import StudentAcademicWorkspace from '../../components/coordinator/StudentAcademicWorkspace';

const returnLabels = {
  Administrator: 'Return to academic terms',
  Coordinator: 'Return to students',
  Advisor: 'Return to overview',
  'Normal Student': 'Return to dashboard',
  'Advising Student': 'Return to dashboard',
};

export default function ProfilePage() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const { user } = useAuth();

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
    <div className="profile-page">
      <PageHeader eyebrow="ACCOUNT" title="My profile" description="Your university account and academic contact details."
        back={<ReturnLink to={homeForRole(user.role)}>{returnLabels[user.role] || 'Return to workspace'}</ReturnLink>}
         />

      {loading && <PortalState tone="loading" title="Loading profile details…" />}
      {dbError && !loading && <PortalState tone="error" title="Your profile could not be loaded" description="Please try again." actionLabel="Retry" onAction={reload} />}
      {!loading && !dbError && profile && (['Normal Student', 'Advising Student'].includes(user.role)
        ? <div className="student-record-page"><StudentAcademicWorkspace studentId={user._id} studentType={user.role} overview={<UserProfileCard profile={profile} />} /></div>
        : <UserProfileCard profile={profile} />)}
    </div>
  );
}
