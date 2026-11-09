import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getMyProfile } from '../../api/profileApi';
import { AlertTriangle, CheckCircle2, User, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/authSession';
import { fetchExtraHoursRequests, settleExtraHoursRequest } from '../../api/extraHoursWorkflowApi';
import ApprovedExtraHoursCostCard from '../../components/student/ApprovedExtraHoursCostCard';
import '../../components/student/approvedExtraHours.css';

export function StudentDashboard() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [extraHoursRequests, setExtraHoursRequests] = useState([]);
  const [extraHoursLoading, setExtraHoursLoading] = useState(false);
  const [extraHoursError, setExtraHoursError] = useState('');
  const [settlingRequestId, setSettlingRequestId] = useState('');

  const reload = () => {
    setLoading(true);
    setError(false);
    setReloadKey((k) => k + 1);
  };

  useEffect(() => {
    let cancelled = false;

    getMyProfile()
      .then((res) => {
        if (cancelled) return;
        if (res && res.data) {
          setProfile(res.data);
          setError(false);
        } else {
          setError(true);
        }
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    if (user?.role !== 'Advising Student') {
      setExtraHoursRequests([]);
      return undefined;
    }
    let cancelled = false;
    setExtraHoursLoading(true);
    setExtraHoursError('');
    fetchExtraHoursRequests({})
      .then(requests => {
        if (!cancelled) setExtraHoursRequests(requests.filter(request => request.coordinatorDecision === 'Approved'));
      })
      .catch(err => {
        if (!cancelled) setExtraHoursError(err.response?.data?.message || 'Could not load approved extra-hours requests.');
      })
      .finally(() => {
        if (!cancelled) setExtraHoursLoading(false);
      });
    return () => { cancelled = true; };
  }, [user?.role, reloadKey]);

  const handleExtraHoursSettlement = async (requestId, option) => {
    setSettlingRequestId(requestId);
    setExtraHoursError('');
    try {
      const updated = await settleExtraHoursRequest(requestId, { option });
      setExtraHoursRequests(previous => previous.map(request => request._id === requestId ? { ...request, ...updated } : request));
    } catch (err) {
      setExtraHoursError(err.response?.data?.message || 'Could not settle this extra-hours request.');
    } finally {
      setSettlingRequestId('');
    }
  };

  if (loading) {
    return (
      <div className="resource-state">
        <p>Loading your student records…</p>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="resource-state" role="alert">
        <p style={{ color: '#b91c1c', fontWeight: 600, fontSize: '15px' }}>
          Cannot connect to the database. try again
        </p>
        <button type="button" className="secondary" onClick={reload}>
          <RefreshCw size={15} /> Retry
        </button>
      </div>
    );
  }

  const isProbation = profile.academicStanding === 'Probation';

  return (
    <div>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ACADEMIC WORKSPACE</p>
          <h1>Welcome, {profile.fullName}</h1>
          <p>Semester overview, advising status, and registered courses.</p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <Link to="/student/profile" className="secondary" style={{ textDecoration: 'none' }}>
            <User size={16} /> View Profile
          </Link>
          <button type="button" className="secondary" onClick={reload} title="Refresh records">
            <RefreshCw size={16} />
          </button>
        </div>
      </div>

      {/* Standing Banner */}
      <div
        className="info-strip"
        style={{
          borderColor: isProbation ? '#fecaca' : '#dfe9fc',
          backgroundColor: isProbation ? '#fef2f2' : '#edf4ff',
          color: isProbation ? '#991b1b' : '#345b91',
        }}
      >
        {isProbation ? <AlertTriangle size={24} color="#b91c1c" /> : <CheckCircle2 size={24} color="#047857" />}
        <div>
          <strong>Academic Standing: {profile.academicStanding || 'Good Standing'}</strong>
          <p style={{ color: isProbation ? '#7f1d1d' : '#6b82a4' }}>
            {isProbation
              ? 'You are on academic probation. Please coordinate with your assigned academic advisor before finalizing course registration.'
              : 'Your academic standing is in good order. You may register for your scheduled courses as per the academic calendar.'}
          </p>
        </div>
      </div>

      {/* Live Database Metrics */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <div className="data-card" style={{ padding: '20px' }}>
          <small style={{ color: '#8390a4', fontWeight: 650, fontSize: '11px' }}>STUDENT ID</small>
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#182844', marginTop: '6px' }}>
            {profile.studentId || '—'}
          </div>
        </div>
        <div className="data-card" style={{ padding: '20px' }}>
          <small style={{ color: '#8390a4', fontWeight: 650, fontSize: '11px' }}>MAJOR</small>
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#182844', marginTop: '6px' }}>
            {profile.major || 'Undeclared'}
          </div>
        </div>
        <div className="data-card" style={{ padding: '20px' }}>
          <small style={{ color: '#8390a4', fontWeight: 650, fontSize: '11px' }}>CURRENT SEMESTER</small>
          <div style={{ fontSize: '20px', fontWeight: 700, color: '#182844', marginTop: '6px' }}>
            Semester {profile.currentSemester || '—'}
          </div>
        </div>
        <div className="data-card" style={{ padding: '20px' }}>
          <small style={{ color: '#8390a4', fontWeight: 650, fontSize: '11px' }}>ASSIGNED ADVISOR</small>
          <div style={{ fontSize: '18px', fontWeight: 700, color: '#182844', marginTop: '6px' }}>
            {profile.assignedAdvisor?.fullName || 'Academic Office'}
          </div>
        </div>
      </div>

      {user?.role === 'Advising Student' && (
        <section className="student-extra-hours-section" aria-labelledby="student-extra-hours-heading">
          <div className="student-extra-hours-heading">
            <div>
              <p className="eyebrow">COORDINATOR APPROVALS</p>
              <h2 id="student-extra-hours-heading">Approved extra hours</h2>
              <p>Review the course-by-course charges and settle approved requests.</p>
            </div>
            {extraHoursRequests.length > 0 && <span>{extraHoursRequests.length} {extraHoursRequests.length === 1 ? 'request' : 'requests'}</span>}
          </div>
          {extraHoursLoading ? <p className="student-extra-hours-message" role="status">Loading your approved requests…</p> : null}
          {extraHoursError && <p className="student-extra-hours-error" role="alert">{extraHoursError}</p>}
          {!extraHoursLoading && !extraHoursError && extraHoursRequests.length === 0 && (
            <p className="student-extra-hours-message">No Coordinator-approved extra-hours requests yet.</p>
          )}
          <div className="student-extra-hours-list">
            {extraHoursRequests.map(request => (
              <ApprovedExtraHoursCostCard
                key={request._id}
                request={request}
                busy={settlingRequestId === request._id}
                onSettle={option => handleExtraHoursSettlement(request._id, option)}
              />
            ))}
          </div>
        </section>
      )}


    </div>
  );
}

export default StudentDashboard;
