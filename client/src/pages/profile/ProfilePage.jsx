import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { getMyProfile } from '../../api/profileApi.js';
import UserProfileCard from '../../components/profile/UserProfileCard.jsx';
import { useAuth, homeForRole } from '../../context/authSession';

export default function ProfilePage() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const navigate = useNavigate();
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

  const handleBackNavigation = () => {
    if (!profile) {
      navigate(homeForRole(user?.role));
      return;
    }
    switch (profile.role) {
      case 'Normal Student':
      case 'Advising Student':
        navigate('/student/dashboard');
        break;
      case 'Advisor':
        navigate('/advisor/dashboard');
        break;
      case 'Coordinator':
        navigate('/coordinator/students');
        break;
      case 'Administrator':
        navigate('/admin/academic-terms');
        break;
      default:
        navigate(homeForRole(user?.role));
    }
  };

  return (
    <div style={pageStyles.container}>
      <div style={pageStyles.topBar}>
        <button type="button" className="secondary" onClick={handleBackNavigation}>
          ← Back to workspace
        </button>
      </div>
      <div className="page-heading"><div><p className="eyebrow">MY ACCOUNT</p><h1>My profile</h1><p>Your university account and academic information.</p></div></div>

      {loading && (
        <div style={pageStyles.centerState} role="status">
          <div style={pageStyles.spinner}></div>
          <p style={pageStyles.stateText}>Loading your profile…</p>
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
  topBar: {
    maxWidth: '800px',
    margin: '0 auto 20px auto',
  },
  centerState: {
    textAlign: 'center',
    padding: '60px 0',
  },
  spinner: {
    width: '36px',
    height: '36px',
    border: '3px solid #e5e7eb',
    borderTop: '3px solid #2663dc',
    borderRadius: '50%',
    margin: '0 auto 14px auto',
    animation: 'spin 1s linear infinite',
  },
  stateText: {
    color: '#000000',
    fontSize: '14px',
  },
};
