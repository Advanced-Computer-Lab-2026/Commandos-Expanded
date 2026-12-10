import { formatMoney } from "../../utils/presentation";
import { formatDate } from '../../utils/presentation';
import { useLocation, useParams } from 'react-router-dom';
import { useAuth } from '../../context/authSession';
import PortalState from '../../components/layout/PortalState';
import ResourceState from '../../components/admin/ResourceState';
import { useAdvisingResource } from '../../components/advising/useAdvisingResource';
import ScheduleCourseSelectionView from '../../components/advisor/ScheduleCourseSelectionView';
import { OpenAdvisingScheduleAction } from '../../components/advisor/BachelorProjectSelectModal';
import RequestExtraHoursModal from '../../pages/advisor/RequestExtraHoursModal';
import { fetchExtraHoursRequests, fetchRequestDetails } from '../../api/extraHoursWorkflowApi';
import ExtraHoursHistory from '../../components/advising/ExtraHoursHistory';
import Modal from '../../components/admin/Modal';
import WithdrawExtraHoursButton from '../../components/advisor/WithdrawExtraHoursButton';
import { useState, useEffect } from 'react';
import StudentDetailHeader from '../../components/coordinator/StudentDetailHeader';
import StudentInformation from '../../components/coordinator/StudentInformation';
import StudentMeetingNotes from '../../components/meetings/StudentMeetingNotes';
import { CalendarDays, Layers, BookOpen, FileText, CreditCard, ListChecks, MessageSquare } from 'lucide-react';
import { StudentAction, StudentActionGroup } from '../../components/coordinator/StudentActionGroups';
import '../../components/advising/advising.css';
import '../../components/coordinator/studentInformation.css';

export default function AdvisingStudentDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const base = user.role === 'Coordinator' ? '/coordinator' : '/advisor';
  const { state, pathname, search } = useLocation();


  const resource = useAdvisingResource(`/advising/students/${id}`, { keepPrevious: true });
  const student = resource.data?.student;
  const studentOnProbation = student?.gpa >= 3.7 || student?.academicStanding === 'Probation';
  const extraHoursBlockedReason = studentOnProbation ? 'Probation students cannot receive extra hours' : '';

  const [scheduleRevision, setScheduleRevision] = useState(0);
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

  const view = new URLSearchParams(search);
  const currentView = view.get('view');
  const extraHoursView = currentView === 'extra-hours' && user.role === 'Advisor';
  const reloadStudent = () => { resource.reload(); setScheduleRevision(value => value + 1); };

  if (currentView === 'information') {
    return student ? <StudentInformation student={student} profilePath={pathname} state={state} />
      : <ResourceState {...resource} retry={resource.reload} />;
  }

  if (student && ['Advisor', 'Coordinator'].includes(user.role) && currentView === 'courses') {
    return <ScheduleCourseSelectionView student={student} studentId={id} profilePath={pathname} state={state}
      draftPath={`${base}/students/${id}/draft`} projectSetup={view.get('tab') === 'project'} onDraftChanged={reloadStudent} />;
  }

  return (
    <div className="advising-content student-details student-details-page student-record-page advisor-student-record">


      <ResourceState {...resource} retry={resource.reload} />

      {student && (
        <div className="student-info-container">
          {!extraHoursView && <StudentDetailHeader
            student={{ ...student, studentType: student.studentType || 'Advising Student' }}
            collapsibleInformation informationTo={`${pathname}?view=information`}
            scheduleActions={<>
              <OpenAdvisingScheduleAction key={id + ':' + scheduleRevision} studentId={id} grouped />
              <StudentAction title="Select Schedule Courses" description="Choose courses and review credit-hour limits." icon={<Layers aria-hidden="true" />} to={`${pathname}?view=courses`} state={state} />
              <StudentAction title="View Schedule" description="View the student timetable without editing." icon={<CalendarDays aria-hidden="true" />} to={`${base}/students/${id}/schedule`} />
            </>}
            recordActions={<>
              {user.role === 'Advisor' && <StudentAction title="Message student" description="Open the advising conversation." icon={<MessageSquare aria-hidden="true" />}
                onClick={() => window.dispatchEvent(new CustomEvent('advising-chat:student', { detail: id }))} />}
              <StudentAction title="View Academic History" description="Completed, current and remaining courses." icon={<BookOpen aria-hidden="true" />} to={`${base}/students/${id}/history`} />
              <StudentAction title="View Transcript" description="Course results and grades by academic year." icon={<FileText aria-hidden="true" />} to={`${base}/students/${id}/transcript`} />
              <StudentAction title="Advising meetings" description="Review this student's appointments and attendance." icon={<CalendarDays aria-hidden="true" />} to={`${base}/meetings?studentId=${id}`} />
            </>}
            additionalActions={user.role === 'Advisor' && <StudentActionGroup title="Credit-Hour Requests">
              <span className="extra-hours-action" tabIndex={extraHoursBlockedReason ? 0 : undefined}
                aria-label={extraHoursBlockedReason ? 'Request extra hours unavailable' : undefined}
                aria-describedby={extraHoursBlockedReason ? 'extra-hours-blocked-message' : undefined}>
                <StudentAction title="Request Extra Hours" description="Request approval for additional courses and credit hours." icon={<CreditCard aria-hidden="true" />} onClick={() => setShowExtraHoursModal(true)}
                  disabled={!currentTermId || !!extraHoursBlockedReason} ariaDescribedby={extraHoursBlockedReason ? 'extra-hours-blocked-message' : undefined} />
                {extraHoursBlockedReason && <span className="extra-hours-probation-tooltip" id="extra-hours-blocked-message" role="tooltip">{extraHoursBlockedReason}</span>}
              </span>
              <StudentAction title="View Extra-Hours Requests" description="Review decisions, settlement history and withdraw pending requests." icon={<ListChecks aria-hidden="true" />} to={`${pathname}?view=extra-hours`} state={state} />
            </StudentActionGroup>}
          />}
          {!extraHoursView && <StudentMeetingNotes key={`notes:${id}`} studentId={id} />}
          {extraHoursView && <header className="student-information-heading"><h1>Extra-hours requests</h1><p>{student.fullName} Â· ID {student.studentId || 'â€”'}</p></header>}
          {extraHoursView && (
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
                          <td><strong>{(request.requestedCourses || []).map(course => course.courseCode).filter(Boolean).join(', ') || 'â€”'}</strong><small>{request.createdAt ? formatDate(request.createdAt) : 'â€”'}</small></td>
                          <td>{request.totalRequestedHours} hours<small>{formatMoney(request.totalCost || 0)}</small></td>
                          <td><span className={`advisor-extra-hours-status ${decision.toLowerCase()}`}>{decision}</span><small>{request.settlementStatus}</small></td>
                          <td><button type="button" className="text-button" disabled={!!historyBusy} onClick={() => openHistory(request._id)}>{historyBusy === request._id ? 'Loading historyâ€¦' : 'View history'}</button>
                            {canWithdraw ? <WithdrawExtraHoursButton requestId={request._id} onWithdrawSuccess={() => setExtraHoursReloadKey(value => value + 1)} /> : !wasWithdrawn && <span className="advisor-extra-hours-locked">Not withdrawable</span>}</td>
                        </tr>
                      );
                    })}</tbody>
                  </table>
                </div>
              )}
            </section>
          )}


          {showExtraHoursModal && !extraHoursBlockedReason && (
            <RequestExtraHoursModal
              studentId={id}
              universityId={student.studentId}
              termId={currentTermId}
              standardAllowance={student.standardAllowance}
              registeredHours={student.plannedOrdinaryHours}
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
