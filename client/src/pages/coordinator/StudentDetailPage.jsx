import { formatDateTime } from '../../utils/presentation';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import RefreshButton from '../../components/layout/RefreshButton';
import { getStudentDetail } from '../../api/studentDetailApi';
import { errorMessage } from '../../api/errorMessage';
import StudentDetailHeader from '../../components/coordinator/StudentDetailHeader';
import StatusBadge from '../../components/layout/StatusBadge';
import StudentAdvisingSummary, { StudentCreditHoursSummary } from '../../components/coordinator/StudentAdvisingSummary';
import RecordTabs from '../../components/layout/RecordTabs';
import AcademicHistoryPage from '../academic/AcademicHistoryPage';
import TranscriptPanel from '../../components/advising/TranscriptPanel';
import AssignAdvisorModal from '../../components/coordinator/AssignAdvisorModal';
import AccountStatusDialog from '../../components/admin/AccountStatusDialog';
import { useAuth } from '../../context/authSession';
import BachelorProjectSelectModal from '../../components/advisor/BachelorProjectSelectModal';

const fmt = (d) => (d ? formatDateTime(d) : '—');

export default function StudentDetailPage({ basePath = '/coordinator/students' }) {
  const { id } = useParams();
  const navigate = useNavigate();

  const {state} = useLocation();
  const returnTo = typeof state?.returnTo === 'string' && (state.returnTo.startsWith(basePath+'?') || (basePath.startsWith('/coordinator/') && state.returnTo.startsWith('/coordinator/pending-work?'))) ? state.returnTo : basePath;
  const handleBack = () => navigate(returnTo);

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [changingStatus, setChangingStatus] = useState(false);
  const [notice, setNotice] = useState('');
  const { user } = useAuth();

  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getStudentDetail(id)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError('');
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err, 'Could not load student'));
      });
    return () => {
      cancelled = true;
    };
  }, [id, reloadKey]);

  if (error) {
    return (
      <div className="resource-state">
        <button type="button" className="secondary" onClick={handleBack}>
          <ArrowLeft size={16} aria-hidden="true" />
          Back
        </button>
        <p role="alert" className="form-error">{error}</p>
      </div>
    );
  }
  if (!data) return <div className="resource-state" role="status">Loading student…</div>;

  const { student, permissions } = data;
  const isAdvising = (student.studentType || student.role) === 'Advising Student';
  const canViewAcademic = isAdvising && ['Advisor', 'Coordinator'].includes(user.role);
  const tabs = [
    { id: 'overview', label: 'Overview', content: <>
      {user.role === 'Administrator' && <section className="data-card account-access" aria-label="Account access">
        <div><h2>Account access</h2><p>Current status: <StatusBadge>{student.accountStatus}</StatusBadge></p><p>Records and advisor assignments are preserved.</p></div>
        <button type="button" className={student.accountStatus === 'Active' ? 'danger' : 'primary'} onClick={() => setChangingStatus(true)}>{student.accountStatus === 'Active' ? 'Deactivate account' : 'Activate account'}</button>
      </section>}
      <StudentAdvisingSummary student={student} showCreditHours={!isAdvising} />
    </> },
    ...(isAdvising ? [{ id: 'credits', label: 'Credit hours', content: <StudentCreditHoursSummary student={student} /> }] : []),
    ...(canViewAcademic ? [
      { id: 'history', label: 'Academic history', content: <AcademicHistoryPage embedded studentId={id} /> },
      { id: 'transcript', label: 'Transcript', content: <TranscriptPanel studentId={id} /> },
      { id: 'planning', label: 'Schedule planning', content: <BachelorProjectSelectModal studentId={id} onDraftChanged={() => setReloadKey(key => key + 1)} /> },
    ] : []),
    { id: 'activity', label: `Recent activity (${student.recentActivity.length})`, content: student.recentActivity.length === 0
      ? <p>No activity recorded yet.</p>
      : <ul className="activity-list record-activity-list">{student.recentActivity.map(a => <li key={a._id}>
        <strong>{a.action}</strong><span>by {a.staffFullName} ({a.staffRole}) — {fmt(a.actionDate)}</span>
      </li>)}</ul> },
  ];


  return (
    <div className="student-details student-record-page">
      <div className="student-record-actions">
        <button type="button" className="secondary student-record-back" onClick={handleBack}>
          <ArrowLeft size={16} aria-hidden="true" />
          Back to results
        </button>
        <div className="student-record-links">
          <RefreshButton onClick={() => setReloadKey(key => key + 1)} />
        </div>
      </div>
      <StudentDetailHeader
        student={student}
        canAssignAdvisor={permissions.canAssignAdvisor}
        onAssignAdvisor={() => setAssigning(true)}
        showAccountStatus={user.role !== 'Administrator'}
      >
        <Link to={`${basePath}/${id}/schedule`} className="secondary">View schedule</Link>
        {(student.studentType || student.role) === 'Advising Student' && ['Coordinator','Administrator'].includes(user.role) &&
          <Link className="secondary" to={`/${user.role === 'Administrator' ? 'admin' : 'coordinator'}/schedule-audit?studentId=${id}`}>Schedule processing history</Link>}
      </StudentDetailHeader>
      {notice && <p className="success-message" role="status">{notice}</p>}
      <RecordTabs key={`${user.role}:${id}`} tabs={tabs} label="Student record sections" />
      {assigning && (
        <AssignAdvisorModal
          student={student}
          onClose={() => setAssigning(false)}
          onAssigned={() => {
            setAssigning(false);
            setReloadKey((k) => k + 1);
          }}
        />
      )}
      {changingStatus && <AccountStatusDialog
        account={{ _id: student.id, fullName: student.fullName, email: student.email, isActive: student.accountStatus === 'Active', updatedAt: student.lastUpdate }}
        onClose={() => setChangingStatus(false)}
        onReload={() => { setChangingStatus(false); setReloadKey(value => value + 1); }}
        onSuccess={account => {
          setChangingStatus(false);
          setData(previous => ({ ...previous, student: { ...previous.student, accountStatus: account.isActive ? 'Active' : 'Inactive', lastUpdate: account.updatedAt } }));
          setNotice(`Account ${account.isActive ? 'activated' : 'deactivated'} successfully.`);
          setReloadKey(value => value + 1);
        }}
      />}
    </div>
  );
}
