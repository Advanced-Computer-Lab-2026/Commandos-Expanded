import StudentDetailHeader from '../../components/coordinator/StudentDetailHeader';
import DetailTabs from '../../components/layout/DetailTabs';
import AcademicHistoryPage from '../academic/AcademicHistoryPage';
import TranscriptPage from '../academic/TranscriptPage';
import StudentSchedulePage from '../schedule/studentSchedules';
import StudentPlansTab from '../../components/advisor/StudentPlansTab';
import { formatMoney } from "../../utils/presentation";
import { formatDate } from '../../utils/presentation';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useAuth } from '../../context/authSession';
import PortalState from '../../components/layout/PortalState';
import ResourceState from '../../components/admin/ResourceState';
import { useAdvisingResource } from '../../components/advising/useAdvisingResource';
import BachelorProjectSelectModal from '../../components/advisor/BachelorProjectSelectModal';
import StudentAdvisingOverviewBanner from '../../components/advisor/StudentAdvisingOverviewBanner';
import RequestExtraHoursModal from '../../pages/advisor/RequestExtraHoursModal';
import { fetchStudentOverview } from '../../api/advisingOverviewApi';
import { fetchExtraHoursRequests, fetchRequestDetails } from '../../api/extraHoursWorkflowApi';
import ExtraHoursHistory from '../../components/advising/ExtraHoursHistory';
import Modal from '../../components/admin/Modal';
import WithdrawExtraHoursButton from '../../components/advisor/WithdrawExtraHoursButton';
import { useState, useEffect } from 'react';
import RefreshButton from '../../components/layout/RefreshButton';
import '../../components/advising/advising.css';

export function StudentAdvisingInformation() {
  const { user } = useAuth();
  if (!['Advisor', 'Coordinator'].includes(user.role)) return null;
  return <div className="advising-content"></div>;
}

export default function AdvisingStudentDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const base = user.role === 'Coordinator' ? '/coordinator' : '/advisor';
  const { state } = useLocation();
  const rosterPath = `${base}/advising-students`;
  const returnTo = typeof state?.returnTo === 'string' && (state.returnTo === rosterPath || state.returnTo.startsWith(`${rosterPath}?`))
    ? state.returnTo : rosterPath;

  const resource = useAdvisingResource(`/advising/students/${id}`, { keepPrevious: true });
  const student = resource.data?.student;
  const studentOnProbation = student?.gpa >= 3.7 || student?.academicStanding === 'Probation';
  const assignedAdvisorId = student?.assignedAdvisor?.id ?? student?.assignedAdvisor?._id ?? student?.assignedAdvisor;
  const studentAssignedToAdvisor = assignedAdvisorId && String(assignedAdvisorId) === String(user._id);
  const extraHoursBlockedReason = studentOnProbation
    ? 'Probation students cannot receive extra hours'
    : user.role === 'Advisor' && !studentAssignedToAdvisor
      ? 'Extra hours can only be requested for your assigned students.'
      : '';

  const [overviewResult, setOverviewResult] = useState(null);
  const [overviewRevision, setOverviewRevision] = useState(0);
  const overview = overviewResult?.studentId === id ? overviewResult.data : null;
  const overviewError = overviewResult?.studentId === id ? overviewResult.error : null;
  const [showExtraHoursModal, setShowExtraHoursModal] = useState(false);
  const [submittedRequestStudentId, setSubmittedRequestStudentId] = useState(null);
  const [extraHoursRequests, setExtraHoursRequests] = useState([]);
  const [extraHoursLoading, setExtraHoursLoading] = useState(false);
  const [extraHoursError, setExtraHoursError] = useState('');
  const [extraHoursReloadKey, setExtraHoursReloadKey] = useState(0);
  const [historyRequest, setHistoryRequest] = useState(null);
  const [historyBusy, setHistoryBusy] = useState('');
  async function openHistory(requestId) {
    setHistoryBusy(requestId); setExtraHoursError('');
    try { setHistoryRequest(await fetchRequestDetails(requestId)); }
    catch (failure) { setExtraHoursError(failure.response?.data?.message || 'Could not load request history.'); }
    finally { setHistoryBusy(''); }
  }

  useEffect(() => {
    let active = true;
    if (id) fetchStudentOverview(id).then(data => {
      if (active) setOverviewResult({ studentId: id, data });
    }).catch(failure => {
      if (active) setOverviewResult({ studentId: id, error: failure.response?.data?.message || 'The calculated advising summary is temporarily unavailable.' });
    });
    return () => { active = false; };
  }, [id, overviewRevision]);

  useEffect(() => {
    if (!id || user.role !== 'Advisor') return undefined;
    let cancelled = false;
    // Reset the request indicators when switching students, before the async fetch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setExtraHoursLoading(true);
    setExtraHoursError('');
    fetchExtraHoursRequests({ studentId: id })
      .then(requests => {
        if (!cancelled) setExtraHoursRequests(requests);
      })
      .catch(err => {
        if (!cancelled) setExtraHoursError(err.response?.data?.message || 'Could not load extra-hours requests.');
      })
      .finally(() => {
        if (!cancelled) setExtraHoursLoading(false);
      });
    return () => { cancelled = true; };
  }, [id, user.role, extraHoursReloadKey]);

  const termResource = useAdvisingResource('/advising/terms');
  const terms = termResource.data?.terms ?? [];
  const currentTerm = terms.find(t => t.isCurrent) || terms[0];
  const currentTermId = currentTerm?._id;

  const reloadStudent = () => { resource.reload(); setOverviewRevision(value => value + 1); };

  return (
    <div className="advising-content student-details student-details-page">
      <Link className="text-button academic-back-link" to={returnTo}>← Advising students</Link>

      <ResourceState {...resource} retry={resource.reload} />

      {student && (
        <div className="student-info-container">
          <StudentDetailHeader student={{ ...student, studentType: student.studentType || 'Advising Student' }}>
            <RefreshButton onClick={() => { reloadStudent(); setExtraHoursReloadKey(value => value + 1); }} />
            {user.role === 'Advisor' && (
              <span className="extra-hours-action" tabIndex={extraHoursBlockedReason ? 0 : undefined}
                aria-label={extraHoursBlockedReason ? 'Request extra hours unavailable' : undefined}
                aria-describedby={extraHoursBlockedReason ? 'extra-hours-blocked-message' : undefined}>
                <button type="button" className="primary" onClick={() => setShowExtraHoursModal(true)}
                  disabled={!currentTermId || !!extraHoursBlockedReason}
                  aria-describedby={extraHoursBlockedReason ? 'extra-hours-blocked-message' : undefined}>
                  Request extra hours
                </button>
                {extraHoursBlockedReason && <span className="extra-hours-probation-tooltip" id="extra-hours-blocked-message" role="tooltip">{extraHoursBlockedReason}</span>}
              </span>
            )}
          </StudentDetailHeader>

          {overviewError && <PortalState tone="error" title="Advising summary could not be loaded" description={overviewError} actionLabel="Try again" onAction={() => setOverviewRevision(value => value + 1)} />}

          <DetailTabs label="Advising student record" tabs={[
            { id: 'overview', label: 'Overview', content: <>{overview && <StudentAdvisingOverviewBanner data={overview} />}          <div className="academic-record-sections">
            <section aria-labelledby="academic-record-title"><h2 id="academic-record-title">Academic record</h2><dl className="portal-summary-list">{Object.entries({
              Major: student.major, Faculty: student.faculty, Semester: student.currentSemester,
              GPA: student.gpa, 'Completed results': student.completedCoursesCount, 'Failed courses': student.failedCoursesCount,
            }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? 'Not recorded'}</dd></div>)}</dl></section>
            <section aria-labelledby="advising-record-title"><h2 id="advising-record-title">Advising record</h2><dl className="portal-summary-list">{Object.entries({
              Advisor: student.assignedAdvisor?.fullName, 'Study group': student.studyGroup,
              ...(!overview ? { 'Credit allowance': student.creditHourAllowance } : {}),
              ...(!overview ? { 'Academic standing': student.academicStanding, Workflow: student.workflowStatus,
                'Blocking step': student.blockingStep, 'Bachelor project eligible': student.bachelorProjectEligibility ? 'Yes' : 'No',
                'Advising reasons': student.advisingReasons?.join(', ') || 'None recorded' } : {}),
            }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? 'Not recorded'}</dd></div>)}</dl></section>
          </div>


</> },
            { id: 'builder', label: 'Schedule builder', content: <>          <div className="advising-panels-wrapper">
            <BachelorProjectSelectModal key={'project:' + id} studentId={id} onDraftChanged={reloadStudent} />
          </div>

</> },
            { id: 'schedule', label: 'Schedule', content: <StudentSchedulePage /> },
            { id: 'credits', label: 'Extra-hours requests', content: <>          {user.role === 'Advisor' && (
            <section className="data-card advisor-extra-hours-requests" aria-labelledby="advisor-extra-hours-title">
              <div className="advisor-extra-hours-heading">
                <div>
                  <h2 id="advisor-extra-hours-title">Extra-hours requests</h2>
                  <p>Track your applications for {student.fullName}. Requests can only be withdrawn before Coordinator approval.</p>
                </div>
                {extraHoursRequests.length > 0 && <span>{extraHoursRequests.length} {extraHoursRequests.length === 1 ? 'request' : 'requests'}</span>}
              </div>
              {extraHoursLoading && <PortalState tone="loading" title="Loading extra-hours requests" />}
              {extraHoursError && <PortalState tone="error" title="Requests could not be loaded" description={extraHoursError} actionLabel="Try again" onAction={() => setExtraHoursReloadKey(value => value + 1)} />}
              {!extraHoursLoading && !extraHoursError && extraHoursRequests.length === 0 && (
                <PortalState title="No extra-hours requests" description="Requests for this student will appear here. Use Request extra hours when additional credits are needed." />
              )}
              {!extraHoursError && extraHoursRequests.length > 0 && (
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Request</th><th>Credits / cost</th><th>Decision / settlement</th><th>Actions</th></tr></thead>
                    <tbody>{extraHoursRequests.map(request => {
                      const wasWithdrawn = request.coordinatorResponseNote?.startsWith('Withdrawn by requesting Advisor');
                      const decision = wasWithdrawn ? 'Withdrawn' : request.coordinatorDecision;
                      const canWithdraw = request.coordinatorDecision === 'Pending' && request.settlementStatus === 'Awaiting Coordinator Approval';
                      return (
                        <tr key={request._id}>
                          <td><strong>{(request.requestedCourses || []).map(course => course.courseCode).filter(Boolean).join(', ') || '—'}</strong><small>{request.createdAt ? formatDate(request.createdAt) : '—'}</small></td>
                          <td>{request.totalRequestedHours} hours<small>{formatMoney(request.totalCost || 0)}</small></td>
                          <td><span className={`advisor-extra-hours-status ${decision.toLowerCase()}`}>{decision}</span><small>{request.settlementStatus}</small></td>
                          <td><button type="button" className="text-button" disabled={!!historyBusy} onClick={() => openHistory(request._id)}>{historyBusy === request._id ? 'Loading history…' : 'View history'}</button>
                            {canWithdraw ? <WithdrawExtraHoursButton requestId={request._id} onWithdrawSuccess={() => setExtraHoursReloadKey(value => value + 1)} /> : !wasWithdrawn && <span className="advisor-extra-hours-locked">Not withdrawable</span>}</td>
                        </tr>
                      );
                    })}</tbody>
                  </table>
                </div>
              )}
            </section>
          )}


</> },
            { id: 'history', label: 'Academic history', content: <AcademicHistoryPage studentId={id} /> },
            { id: 'transcript', label: 'Transcript', content: <TranscriptPage studentId={id} /> },
            { id: 'activity', label: 'Activity', content: <div className="table-scroll"><table><thead><tr><th>Request</th><th>Submitted</th><th>Decision</th><th>History</th></tr></thead><tbody>{extraHoursRequests.map(request => <tr key={request._id}><td>{request.totalRequestedHours} extra hours</td><td>{formatDate(request.createdAt)}</td><td>{request.coordinatorDecision}</td><td><button type="button" className="text-button" disabled={!!historyBusy} onClick={() => openHistory(request._id)}>View history</button></td></tr>)}{!extraHoursRequests.length && <tr><td colSpan={4}>No extra-hours activity recorded.</td></tr>}</tbody></table></div> },
            ...(user.role === 'Advisor' ? [{ id: 'graduation' , label: 'Graduation plan', content: <StudentPlansTab studentId={id} /> }] : []),
          ]} />

          {showExtraHoursModal && !extraHoursBlockedReason && (
            <RequestExtraHoursModal
              studentId={id}
              universityId={student.studentId}
              termId={currentTermId}
              standardAllowance={overview?.standardAllowance}
              onClose={() => setShowExtraHoursModal(false)}
              onSuccess={() => {
                setShowExtraHoursModal(false);
                setSubmittedRequestStudentId(id);
                reloadStudent();
                setExtraHoursReloadKey(value => value + 1);
              }}
            />
          )}


        </div>
      )}
      {historyRequest && <Modal title="Extra-hours request history" onClose={() => setHistoryRequest(null)}>
        <div style={{ padding: 20 }}><ExtraHoursHistory history={historyRequest.history} /><button type="button" className="secondary" onClick={() => setHistoryRequest(null)}>Close history</button></div>
      </Modal>}
      {submittedRequestStudentId === id && <Modal title="Request submitted successfully" onClose={() => setSubmittedRequestStudentId(null)}>
        <div className="modal-body extra-hours-submission-success" role="status">
          <svg className="extra-hours-success-mark" width="80" height="80" viewBox="0 0 80 80" fill="none" aria-hidden="true">
            <circle className="extra-hours-success-circle" cx="40" cy="40" r="32" pathLength="1" />
            <path className="extra-hours-success-check" d="M25 40L35 50L55 29" pathLength="1" />
          </svg>
          <p>Your request is awaiting Coordinator review.</p>
        </div>
        <div className="modal-actions"><button type="button" className="primary" data-autofocus onClick={() => setSubmittedRequestStudentId(null)}>Done</button></div>
      </Modal>}
    </div>
  );
}
