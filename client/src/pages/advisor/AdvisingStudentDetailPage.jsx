import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../context/authSession';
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

  const resource = useAdvisingResource(`/advising/students/${id}`, { keepPrevious: true });
  const student = resource.data?.student;

  const [overview, setOverview] = useState(null);
  const [showExtraHoursModal, setShowExtraHoursModal] = useState(false);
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
    if (id) {
      fetchStudentOverview(id).then(setOverview).catch(console.error);
    }
  }, [id]);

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

  return (
    <div className="advising-content student-details">
      <div className="action-bar">
        <Link className="secondary" to={`${base}/advising-students`}>Back to advising students</Link>
        <Link className="secondary" to={`${base}/students/${id}/schedule`}>View student schedule</Link>
        <Link className="secondary" to={`${base}/students/${id}/history`}>View academic history</Link>
        <Link className="secondary" to={`${base}/students/${id}/transcript`}>View transcript</Link>
        <button
          className="primary-btn"
          onClick={() => setShowExtraHoursModal(true)}
          disabled={!currentTermId}
        >
          Request Extra Hours
        </button>
      </div>

      <ResourceState {...resource} retry={resource.reload} />

      {student && (
        <div className="student-info-container">
          <div className="page-heading">
            <div>
              <p className="eyebrow">STUDENT ADVISING DETAILS</p>
              <h1>{student.fullName}</h1>
              <p>{student.studentId || 'Student ID not recorded'} · {student.email}</p>
            </div>
          </div>

          {overview && <StudentAdvisingOverviewBanner data={overview} />}

          <div className="info-card-grid">
            {Object.entries({
              Major: student.major,
              Faculty: student.faculty,
              'Current Semester': student.currentSemester,
              GPA: student.gpa,
              'Academic standing': student.academicStanding,
              'Assigned advisor': student.assignedAdvisor?.fullName,
              'Study group': student.studyGroup,
              'Workflow status': student.workflowStatus,
              'Blocking step': student.blockingStep,
              'Credit hour allowance': student.creditHourAllowance,
              'Bachelor project eligible': student.bachelorProjectEligibility ? 'Yes' : 'No',
              'Advising reasons': student.advisingReasons?.join(', ') || 'None recorded',
              'Completed results': student.completedCoursesCount,
              'Failed courses': student.failedCoursesCount
            }).map(([label, value]) => (
              <div className="info-card" key={label}>
                <span className="card-label">{label}</span>
                <span className="card-value">{value ?? 'Not recorded'}</span>
              </div>
            ))}
          </div>

          {user.role === 'Advisor' && (
            <section className="data-card advisor-extra-hours-requests" aria-labelledby="advisor-extra-hours-title">
              <div className="advisor-extra-hours-heading">
                <div>
                  <h2 id="advisor-extra-hours-title">Extra-hours requests</h2>
                  <p>Track your applications for {student.fullName}. Requests can only be withdrawn before Coordinator approval.</p>
                </div>
                {extraHoursRequests.length > 0 && <span>{extraHoursRequests.length} {extraHoursRequests.length === 1 ? 'request' : 'requests'}</span>}
              </div>
              {extraHoursLoading && <p className="advisor-extra-hours-message" role="status">Loading requests…</p>}
              {extraHoursError && <p className="form-error" role="alert">{extraHoursError}</p>}
              {!extraHoursLoading && !extraHoursError && extraHoursRequests.length === 0 && (
                <p className="advisor-extra-hours-message">No extra-hours requests have been submitted for this student.</p>
              )}
              {!extraHoursError && extraHoursRequests.length > 0 && (
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Submitted</th><th>Courses</th><th>Hours</th><th>Cost</th><th>Decision</th><th>Settlement</th><th>Action</th></tr></thead>
                    <tbody>{extraHoursRequests.map(request => {
                      const wasWithdrawn = request.coordinatorResponseNote?.startsWith('Withdrawn by requesting Advisor');
                      const decision = wasWithdrawn ? 'Withdrawn' : request.coordinatorDecision;
                      const canWithdraw = request.coordinatorDecision === 'Pending' && request.settlementStatus === 'Awaiting Coordinator Approval';
                      return (
                        <tr key={request._id}>
                          <td>{request.createdAt ? new Date(request.createdAt).toLocaleDateString() : '—'}</td>
                          <td>{(request.requestedCourses || []).map(course => course.courseCode).filter(Boolean).join(', ') || '—'}</td>
                          <td>{request.totalRequestedHours}h</td>
                          <td>{Number(request.totalCost || 0).toLocaleString()} EGP</td>
                          <td><span className={`advisor-extra-hours-status ${decision.toLowerCase()}`}>{decision}</span></td>
                          <td>{request.settlementStatus}</td>
                          <td><button type="button" className="secondary" disabled={!!historyBusy} onClick={() => openHistory(request._id)}>{historyBusy === request._id ? 'Loading history…' : 'View history'}</button>
                            {canWithdraw ? <WithdrawExtraHoursButton requestId={request._id} onWithdrawSuccess={() => setExtraHoursReloadKey(value => value + 1)} /> : <span className="advisor-extra-hours-locked">Not withdrawable</span>}</td>
                        </tr>
                      );
                    })}</tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          <div className="advising-panels-wrapper">
            <BachelorProjectSelectModal key={'project:' + id} studentId={id} onDraftChanged={resource.reload} />
          </div>

          {showExtraHoursModal && (
            <RequestExtraHoursModal
              studentId={id}
              termId={currentTermId}
              onClose={() => setShowExtraHoursModal(false)}
              onSuccess={() => {
                setShowExtraHoursModal(false);
                resource.reload();
                setExtraHoursReloadKey(value => value + 1);
              }}
            />
          )}

          <style jsx>{`
            .action-bar {
              display: flex;
              gap: 0.5rem;
              margin-bottom: 2rem;
              flex-wrap: wrap;
            }
            .primary-btn {
              background: var(--accent);
              color: white;
              border: none;
              padding: 0.5rem 1rem;
              border-radius: 4px;
              cursor: pointer;
              font-weight: 600;
            }
            .primary-btn:disabled {
              background: #ccc;
              cursor: not-allowed;
            }
            .info-card-grid {
              display: grid;
              grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
              gap: 1rem;
              margin-bottom: 2rem;
            }
            .info-card {
              background: var(--bg);
              border: 1px solid var(--border);
              padding: 1rem;
              border-radius: 8px;
              display: flex;
              flex-direction: column;
              gap: 0.5rem;
              box-shadow: var(--shadow);
            }
            .card-label {
              font-size: 0.75rem;
              text-transform: uppercase;
              color: var(--text);
              opacity: 0.7;
              font-weight: 600;
            }
            .card-value {
              font-size: 1rem;
              font-weight: 500;
              color: var(--text-h);
            }
            .advising-panels-wrapper {
              display: flex;
              flex-direction: column;
              gap: 2rem;
              margin-top: 2rem;
            }
          `}</style>
        </div>
      )}
      {historyRequest && <Modal title="Extra-hours request history" onClose={() => setHistoryRequest(null)}>
        <div style={{ padding: 20 }}><ExtraHoursHistory history={historyRequest.history} /><button type="button" className="secondary" onClick={() => setHistoryRequest(null)}>Close history</button></div>
      </Modal>}
    </div>
  );
}
