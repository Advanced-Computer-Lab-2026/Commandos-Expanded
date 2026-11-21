import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getMyProfile } from '../../api/profileApi';
import { AlertTriangle, CheckCircle2, User, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/authSession';
import { fetchExtraHoursRequests, settleExtraHoursRequest } from '../../api/extraHoursWorkflowApi';
import ApprovedExtraHoursCostCard from '../../components/student/ApprovedExtraHoursCostCard';
import '../../components/student/approvedExtraHours.css';
import PortalState from '../../components/layout/PortalState';
import TableDetailRow from '../../components/layout/TableDetailRow';
import StatusBadge from '../../components/layout/StatusBadge';
import Modal from '../../components/admin/Modal';
import { formatDateTime, formatMoney } from '../../utils/presentation';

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
  const [selectedRequestId, setSelectedRequestId] = useState(null);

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
    let cancelled = false;
    if (user?.role !== 'Advising Student') {
      queueMicrotask(() => { if (!cancelled) setExtraHoursRequests([]); });
      return () => { cancelled = true; };
    }
    queueMicrotask(() => { if (!cancelled) { setExtraHoursLoading(true); setExtraHoursError(''); } });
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
          <p>{user.role === 'Advising Student' ? 'Semester overview, advising status, and registered courses.' : 'Semester overview and registered courses.'}</p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <Link to="/student/profile" className="secondary" style={{ textDecoration: 'none' }}>
            <User size={16} /> View profile
          </Link>

        </div>
      </div>

      <div className={`info-strip ed-standing ${isProbation ? "ed-standing--probation" : ""}`}>
        {isProbation ? <AlertTriangle size={22} /> : <CheckCircle2 size={22} />}
        <div>
          <strong>Academic standing: {profile.academicStanding || "Good Standing"}</strong>
          <p>{isProbation
            ? "You are on academic probation. Please coordinate with your assigned advisor before finalizing course registration."
            : "Your academic standing is in good order. You may register for your scheduled courses as per the academic calendar."}</p>
        </div>
      </div>
      <div className="ed-student-facts">
        {[
          ["Student ID", profile.studentId || "—"],
          ["Major", profile.major || "Undeclared"],
          ["Current semester", `Semester ${profile.currentSemester || "—"}`],
          [user.role === "Advising Student" ? "Assigned advisor" : "Academic support", profile.assignedAdvisor?.fullName || (user.role === "Advising Student" ? "Not assigned" : "Academic Office")],
        ].map(([label, value]) => <div key={label}><small>{label}</small><strong>{value}</strong></div>)}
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
          {extraHoursLoading ? <PortalState tone="loading" title="Checking approved requests" /> : null}
          {extraHoursError && <PortalState tone="error" title="Approved requests couldn’t be loaded" description={extraHoursError} actionLabel="Retry" onAction={reload} />}
          {!extraHoursLoading && !extraHoursError && extraHoursRequests.length === 0 && (
            <PortalState title="No approved extra-hours requests" description="When a coordinator approves your request, its charges and settlement options will appear here." />
          )}
          {!!extraHoursRequests.length && <div className="table-scroll"><table><thead><tr><th>Approved hours</th><th>Cost</th><th>Submitted (Cairo)</th><th>Settlement status</th></tr></thead><tbody>{extraHoursRequests.map(request => <TableDetailRow key={request._id} onOpen={() => setSelectedRequestId(request._id)}><td>{request.totalRequestedHours}</td><td>{formatMoney(request.totalCost)}</td><td>{formatDateTime(request.createdAt)}</td><td><StatusBadge>{request.settlementStatus}</StatusBadge></td></TableDetailRow>)}</tbody></table></div>}
            {extraHoursRequests.filter(request => request._id === selectedRequestId).map(request => <Modal variant="sheet" key={request._id} title="Approved extra-hours request" busy={!!settlingRequestId} onClose={() => setSelectedRequestId(null)}><div className="modal-body">
              <ApprovedExtraHoursCostCard
                key={request._id}
                request={request}
                busy={settlingRequestId === request._id}
                onSettle={option => handleExtraHoursSettlement(request._id, option)}
              />
            </div></Modal>)}
        </section>
      )}


    </div>
  );
}

export default StudentDashboard;
