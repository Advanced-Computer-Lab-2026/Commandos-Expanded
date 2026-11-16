import { useEffect, useState } from 'react';
import PageHeader, { ReturnLink } from '../../components/layout/PageHeader';
import RefreshButton from '../../components/layout/RefreshButton';
import { RefreshCw } from 'lucide-react';
import { useAuth, homeForRole } from '../../context/authSession';
import { getMyProfile } from '../../api/profileApi.js';
import UserProfileCard from '../../components/profile/UserProfileCard.jsx';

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
    <div style={pageStyles.container}>
      <PageHeader eyebrow="ACCOUNT" title="My profile" description="Your university account and academic contact details."
        back={<ReturnLink to={homeForRole(user.role)}>{returnLabels[user.role] || 'Return to workspace'}</ReturnLink>}
        actions={<RefreshButton disabled={loading} onClick={reload} />} />

      {loading && (
        <div style={pageStyles.centerState}>
          <div style={pageStyles.spinner}></div>
          <p style={pageStyles.stateText}>Loading profile details…</p>
        </div>
      )}

      {dbError && !loading && (
        <div className="resource-state" role="alert">
          <p style={{ color: '#000000', fontWeight: 600, fontSize: '15px', marginBottom: '12px' }}>
            Your profile could not be loaded. Please try again.
          </p>
          <button type="button" className="secondary" onClick={reload}>
            <RefreshCw size={15} /> Retry
          </button>
        </div>
      )}

      {!loading && !dbError && profile && <UserProfileCard profile={profile} />}
    </div>
  );
}

const pageStyles = {
  container: {
    padding: '10px 0 30px',
    backgroundColor: 'transparent',
    minHeight: 'auto',
    boxSizing: 'border-box',
    fontFamily: 'inherit',
    color: '#000000',
  },
  centerState: {
    textAlign: 'center',
    padding: '60px 0',
  },
  spinner: {
    width: '36px',
    height: '36px',
    border: '3px solid #e5e7eb',
    borderTop: '3px solid var(--forest)',
    borderRadius: '50%',
    margin: '0 auto 14px auto',
    animation: 'spin 1s linear infinite',
  },
  stateText: {
    color: '#000000',
    fontSize: '14px',
  },
};
