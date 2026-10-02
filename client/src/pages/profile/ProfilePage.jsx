import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getMyProfile } from '../../api/profileApi.js';
import UserProfileCard from '../../components/profile/UserProfileCard.jsx';

export default function ProfilePage() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    let isMounted = true;

    const fetchProfileData = async () => {
      try {
        setLoading(true);
        const res = await getMyProfile();
        if (isMounted) {
          setProfile(res.data);
          setError(null);
        }
      } catch (err) {
        if (isMounted) {
          setError(err.response?.data?.message || 'Failed to load profile information.');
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
  }, []);

  const handleBackNavigation = () => {
    if (!profile) {
      navigate(-1);
      return;
    }
    // Reversible navigation directly back to user's home dashboard
    switch (profile.role) {
      case 'Normal Student':
      case 'Advising Student':
        navigate('/student/dashboard');
        break;
      case 'Advisor':
        navigate('/advisor/dashboard');
        break;
      case 'Coordinator':
        navigate('/coordinator/advisors');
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
      {/* Reversible Back Navigation Button */}
      <div style={pageStyles.topBar}>
        <button onClick={handleBackNavigation} style={pageStyles.backButton}>
          ← Back to Dashboard
        </button>
      </div>

      {loading && (
        <div style={pageStyles.centerState}>
          <div style={pageStyles.spinner}></div>
          <p style={pageStyles.stateText}>Loading profile details...</p>
        </div>
      )}

      {error && !loading && (
        <div style={pageStyles.errorCard}>
          <h3 style={pageStyles.errorTitle}>Error Loading Profile</h3>
          <p style={pageStyles.errorMessage}>{error}</p>
          <button
            onClick={() => window.location.reload()}
            style={pageStyles.retryButton}
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && profile && <UserProfileCard profile={profile} />}
    </div>
  );
}

const pageStyles = {
  container: {
    padding: '40px 20px',
    backgroundColor: '#f9fafb',
    minHeight: '100vh',
    boxSizing: 'border-box',
    fontFamily: 'system-ui, -apple-system, sans-serif',
  },
  topBar: {
    maxWidth: '800px',
    margin: '0 auto 24px auto',
  },
  backButton: {
    background: '#ffffff',
    border: '1px solid #d1d5db',
    borderRadius: '8px',
    padding: '8px 16px',
    fontSize: '14px',
    fontWeight: '600',
    color: '#374151',
    cursor: 'pointer',
    transition: 'all 0.2s',
  },
  centerState: {
    textAlign: 'center',
    padding: '60px 0',
  },
  spinner: {
    width: '40px',
    height: '40px',
    border: '4px solid #e5e7eb',
    borderTop: '4px solid #1e3a8a',
    borderRadius: '50%',
    margin: '0 auto 16px auto',
    animation: 'spin 1s linear infinite',
  },
  stateText: {
    color: '#6b7280',
    fontSize: '15px',
  },
  errorCard: {
    maxWidth: '600px',
    margin: '40px auto',
    backgroundColor: '#fef2f2',
    border: '1px solid #f87171',
    borderRadius: '8px',
    padding: '24px',
    textAlign: 'center',
  },
  errorTitle: {
    color: '#991b1b',
    margin: '0 0 8px 0',
  },
  errorMessage: {
    color: '#7f1d1d',
    fontSize: '14px',
    marginBottom: '16px',
  },
  retryButton: {
    backgroundColor: '#dc2626',
    color: '#ffffff',
    border: 'none',
    padding: '8px 16px',
    borderRadius: '6px',
    fontWeight: '600',
    cursor: 'pointer',
  },
};