import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { getMyProfile } from '../../api/profileApi.js';
import UserProfileCard from '../../components/profile/UserProfileCard.jsx';

export default function ProfilePage() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const navigate = useNavigate();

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
      navigate(-1);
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
        navigate(-1);
    }
  };

  return (
    <div style={pageStyles.container}>
      <div style={pageStyles.topBar}>
        <button onClick={handleBackNavigation} style={pageStyles.backButton}>
          ← Back to Dashboard
        </button>
      </div>

      {loading && (
        <div style={pageStyles.centerState}>
          <div style={pageStyles.spinner}></div>
          <p style={pageStyles.stateText}>Loading profile details from database…</p>
        </div>
      )}

      {dbError && !loading && (
        <div className="resource-state" role="alert">
          <p style={{ color: '#000000', fontWeight: 600, fontSize: '15px', marginBottom: '12px' }}>
            Cannot connect to the database. try again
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
  backButton: {
    background: '#ffffff',
    border: '1px solid #d1d5db',
    borderRadius: '7px',
    padding: '8px 16px',
    fontSize: '13px',
    fontWeight: '600',
    color: '#000000',
    cursor: 'pointer',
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
