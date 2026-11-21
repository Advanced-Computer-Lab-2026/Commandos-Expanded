import { formatDateTime } from '../../utils/presentation';
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { ArrowLeft, CalendarDays, Layers, BookOpen, FileText, Clock, ListChecks } from 'lucide-react';
import RefreshButton from '../../components/layout/RefreshButton';
import { getStudentDetail } from '../../api/studentDetailApi';
import { errorMessage } from '../../api/errorMessage';
import StudentDetailHeader from '../../components/coordinator/StudentDetailHeader';
import StudentAdvisingSummary from '../../components/coordinator/StudentAdvisingSummary';
import StudentInformation from '../../components/coordinator/StudentInformation';
import StudentRecordReturnLink from '../../components/layout/StudentRecordReturnLink';
import { StudentAction } from '../../components/coordinator/StudentActionGroups';
import AssignAdvisorModal from '../../components/coordinator/AssignAdvisorModal';
import AccountStatusDialog from '../../components/admin/AccountStatusDialog';
import { useAuth } from '../../context/authSession';
import ScheduleCourseSelectionView from '../../components/advisor/ScheduleCourseSelectionView';
import { OpenAdvisingScheduleAction } from '../../components/advisor/BachelorProjectSelectModal';

const fmt = (d) => (d ? formatDateTime(d) : '—');

export default function StudentDetailPage({ basePath = '/coordinator/students' }) {
  const { id } = useParams();
  const navigate = useNavigate();

  const {state, search} = useLocation();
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
  const collapsibleInformation = ['Administrator', 'Coordinator'].includes(user.role);
  const canViewCourseSelection = student.studentType === 'Advising Student' && ['Advisor', 'Coordinator'].includes(user.role);

  if (new URLSearchParams(search).get('view') === 'activity') {
    const activity = student.recentActivity || [];
    return <div className="student-details student-record-page student-recent-activity-page">
      <StudentRecordReturnLink to={`${basePath}/${id}`} state={state} />
      <header><h1>Recent Activity</h1><p>{student.fullName} · ID {student.studentId || '—'}</p></header>
      <section aria-label="Recent activity">
        <h2>Recent activity ({activity.length})</h2>
        {!activity.length ? <p>No activity recorded yet.</p> : <ul className="activity-list">
          {activity.map(a => <li key={a._id}>
            <strong>{a.action}</strong>
            <span>by {a.staffFullName} ({a.staffRole}) — {fmt(a.actionDate)}</span>
          </li>)}
        </ul>}
      </section>
    </div>;
  }

  if (canViewCourseSelection && new URLSearchParams(search).get('view') === 'courses') {
    return <ScheduleCourseSelectionView student={student} studentId={id} profilePath={`${basePath}/${id}`} state={state} onDraftChanged={() => setReloadKey(key => key + 1)} />;
  }

  if (collapsibleInformation && new URLSearchParams(search).get('view') === 'information') {
    return <StudentInformation student={student} profilePath={`${basePath}/${id}`} state={state} />;
  }

  return (
    <div className="student-details student-record-page">
      <div className="student-record-actions">
        <button type="button" className="secondary student-record-back" onClick={handleBack}>
          <ArrowLeft size={16} aria-hidden="true" />
          Back to results
        </button>
        {!['Administrator', 'Coordinator'].includes(user.role) && <div className="student-record-links">
          <RefreshButton onClick={() => setReloadKey(key => key + 1)} />
        </div>}
      </div>
      <StudentDetailHeader
        key={id}
        student={student}
        collapsibleInformation={collapsibleInformation}
        informationTo={collapsibleInformation ? `${basePath}/${id}?view=information` : undefined}
        canAssignAdvisor={permissions.canAssignAdvisor}
        onAssignAdvisor={() => setAssigning(true)}
        scheduleActions={<>
          {canViewCourseSelection && <OpenAdvisingScheduleAction key={id + ':' + reloadKey} studentId={id} grouped />}
          {canViewCourseSelection && <StudentAction title="Select Schedule Courses" description="Choose courses and review credit-hour limits." icon={<Layers aria-hidden="true" />} to={`${basePath}/${id}?view=courses`} state={state} />}
          {user.role === 'Coordinator' && student.studentType === 'Normal Student' && <StudentAction title="Assign Schedule Template" description="Choose a published template and assign the student to its group." icon={<Layers aria-hidden="true" />} to="/coordinator/schedule-templates" state={{ assignmentStudent: student, returnTo: `${basePath}/${id}` }} />}
          <StudentAction title="View Schedule" description="View the student timetable without editing." icon={<CalendarDays aria-hidden="true" />} to={`${basePath}/${id}/schedule`} />
        </>}
        recordActions={canViewCourseSelection && <>
          <StudentAction title="View Academic History" description="Completed, current and remaining courses." icon={<BookOpen aria-hidden="true" />} to={`${basePath}/${id}/history`} state={{returnTo}} />
          <StudentAction title="View Transcript" description="Course results and grades by academic year." icon={<FileText aria-hidden="true" />} to={`${basePath}/${id}/transcript`} />
        </>}
        activityActions={<>
          <StudentAction title="View Recent Activity" description="See recent staff actions for this student." icon={<Clock aria-hidden="true" />} to={`${basePath}/${id}?view=activity`} state={state} />
          {(student.studentType || student.role) === 'Advising Student' && ['Coordinator','Administrator'].includes(user.role) &&
            <StudentAction title="Schedule Processing History" description="Review processing, reopening, versions and reasons." icon={<ListChecks aria-hidden="true" />} to={`/${user.role === 'Administrator' ? 'admin' : 'coordinator'}/schedule-audit?studentId=${id}`} />}
        </>}
      />
      {notice && <p className="success-message" role="status">{notice}</p>}
      {user.role === 'Administrator' && <section className="data-card account-access" aria-label="Account access">
        <div><h2>Account access</h2><p>Current status: {student.accountStatus}. Records and advisor assignments are preserved.</p></div>
        <button type="button" className={student.accountStatus === 'Active' ? 'danger' : 'primary'} onClick={() => setChangingStatus(true)}>{student.accountStatus === 'Active' ? 'Deactivate account' : 'Activate account'}</button>
      </section>}

      {!collapsibleInformation && <StudentAdvisingSummary student={student} />}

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
