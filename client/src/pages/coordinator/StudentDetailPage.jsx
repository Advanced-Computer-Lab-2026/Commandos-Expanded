import { formatDateTime } from '../../utils/presentation';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import RefreshButton from '../../components/layout/RefreshButton';
import { getStudentDetail } from '../../api/studentDetailApi';
import { errorMessage } from '../../api/errorMessage';
import StudentDetailHeader from '../../components/coordinator/StudentDetailHeader';
import AssignAdvisorModal from '../../components/coordinator/AssignAdvisorModal';
import AccountStatusDialog from '../../components/admin/AccountStatusDialog';
import { useAuth } from '../../context/authSession';
import BachelorProjectSelectModal from '../../components/advisor/BachelorProjectSelectModal';
import { StudentAdvisingInformation } from '../advisor/AdvisingStudentDetailPage';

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
  const isAdvising = student.studentType === 'Advising Student';
  // Facts grouped by what they describe, so related information reads together.
  const factGroups = [
    ['Academic profile', [
      ['Major', student.major || 'Undeclared'],
      ['Faculty', student.faculty],
      ['Current semester', student.currentSemester ?? '—'],
      ['Study group', student.studyGroup || '—'],
    ]],
    ['Academic progress', [
      ['GPA', student.gpa ?? '—'],
      ['Completed courses', student.completedCoursesCount],
      ['Failed courses', student.failedCoursesCount],
      ['Bachelor project eligible', student.bachelorProjectEligibility ? 'Yes' : 'No'],
    ]],
    ['Credit hours', [
      ['Credit hour allowance', student.creditHourAllowance],
      ...(isAdvising ? [
        ['Standard allowance', student.standardAllowance == null ? 'Not recorded' : `${student.standardAllowance} hours`],
        ['Assumed ordinary-course hours', student.plannedOrdinaryHours == null ? 'Not set' : `${student.plannedOrdinaryHours} hours`],
        ['Assumed total hours', student.plannedSemesterLoad == null ? 'Not set' : `${student.plannedSemesterLoad} hours`],
      ] : []),
    ]],
    ['Advising status', [
      ['Blocking step', student.blockingStep],
      ['Advising reasons', student.advisingReasons?.length ? student.advisingReasons.join(', ') : '—'],
      ['Last update', fmt(student.lastUpdate)],
    ]],
  ];

  return (
    <div className="student-details student-record-page">
      <div className="student-record-actions">
        <button type="button" className="secondary student-record-back" onClick={handleBack}>
          <ArrowLeft size={16} aria-hidden="true" />
          Back to results
        </button>
        <div className="student-record-links">
        <Link to={`${basePath}/${id}/schedule`} className="secondary">View student schedule</Link>
        {(student.studentType || student.role) === 'Advising Student' && ['Advisor', 'Coordinator'].includes(user.role) &&
          <Link to={`${basePath}/${id}/history`} state={{returnTo}} className="secondary">View academic history</Link>}
        {(student.studentType || student.role) === 'Advising Student' && ['Advisor', 'Coordinator'].includes(user.role) &&
          <Link to={`${basePath}/${id}/transcript`} className="secondary">View transcript</Link>}
        {(student.studentType || student.role) === 'Advising Student' && ['Coordinator','Administrator'].includes(user.role) &&
          <Link className="secondary" to={`/coordinator/schedule-audit?studentId=${id}`}>Schedule processing history</Link>}
          <RefreshButton onClick={() => setReloadKey(key => key + 1)} />
        </div>
      </div>
      <StudentDetailHeader
        student={student}
        canAssignAdvisor={permissions.canAssignAdvisor}
        onAssignAdvisor={() => setAssigning(true)}
      />
      {notice && <p className="success-message" role="status">{notice}</p>}
      {user.role === 'Administrator' && <section className="data-card account-access" aria-label="Account access">
        <div><h2>Account access</h2><p>Current status: {student.accountStatus}. Records and advisor assignments are preserved.</p></div>
        <button type="button" className={student.accountStatus === 'Active' ? 'danger' : 'primary'} onClick={() => setChangingStatus(true)}>{student.accountStatus === 'Active' ? 'Deactivate account' : 'Activate account'}</button>
      </section>}

      <div className="student-fact-groups">
      {factGroups.map(([title, facts]) => (
        <section key={title} className="student-fact-group" aria-label={title}>
          <h2 className="student-fact-group-title">{title}</h2>
          <div className="student-facts">
            {facts.map(([label, value]) => (
              <div key={label} className="student-fact">
                <small>{label}</small>
                <div>{value}</div>
              </div>
            ))}
          </div>
        </section>
      ))}
      </div>

      <details className="portal-detail-section activity-card"><summary>Recent activity ({student.recentActivity.length})</summary>
      {student.recentActivity.length === 0 ? (
        <p>No activity recorded yet.</p>
      ) : (
        <ul className="activity-list">
          {student.recentActivity.map((a) => (
            <li key={a._id}>
              <strong>{a.action}</strong>
              <span>by {a.staffFullName} ({a.staffRole}) — {fmt(a.actionDate)}</span>
            </li>
          ))}
        </ul>
      )}

      </details>
      {student.studentType === 'Advising Student' && ['Advisor', 'Coordinator'].includes(user.role) && <BachelorProjectSelectModal key={'project:' + id} studentId={id} onDraftChanged={() => setReloadKey(key => key + 1)} />}
      {student.studentType === 'Advising Student' && user.role === 'Coordinator' && <section aria-label="Student advising information"><h2>Student advising details</h2><StudentAdvisingInformation studentId={id} /></section>}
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
