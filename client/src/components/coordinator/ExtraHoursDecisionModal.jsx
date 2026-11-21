import TableDetailRow from '../layout/TableDetailRow';
import { formatMoney, formatDateTime } from "../../utils/presentation";
import StatusBadge from '../layout/StatusBadge';
import { useEffect, useRef, useState } from 'react';
import { Check, Clock3, CreditCard, X } from 'lucide-react';
import ExtraHoursHistory from '../advising/ExtraHoursHistory';
import { containDialogFocus } from '../layout/dialogFocus';
import ConfirmDialog from '../layout/ConfirmDialog';

const formatDate = formatDateTime;

const ExtraHoursDecisionModal = ({ request, onClose, onDecide, inline = false }) => {
  const [decision, setDecision] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const closeButton = useRef(null);
  useEffect(() => {
    const opener = document.activeElement;
    closeButton.current?.focus();
    return () => opener?.focus();
  }, []);
  const courses = request.requestedCourses ?? [];
  const canAdjudicate = request.coordinatorDecision === 'Pending';
  const eligibility = request.eligibility;
  const approvalBlocked = decision === 'Approved' && !eligibility?.eligible;

  const handleSubmit = event => {
    event.preventDefault();
    if (!decision || !note.trim()) {
      setError('Choose a decision and add a response note before submitting.');
      return;
    }
    if (approvalBlocked) { setError('Approval is blocked by the eligibility checks below. You can reject this request.'); return; }
    setConfirming(true);
  };
  const saveDecision = async () => {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      await onDecide(request._id, { decision, note: note.trim() });
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not save the decision. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={inline ? "eh-review-inspector" : "eh-modal-backdrop"} onMouseDown={event => event.target === event.currentTarget && !loading && onClose()}>
      <section className="eh-decision-modal" role={inline ? "region" : "dialog"} aria-modal={inline ? undefined : true} aria-labelledby="eh-modal-title" aria-describedby="eh-modal-description" onKeyDown={event => { if (!inline) containDialogFocus(event); if (event.key === 'Escape' && !loading) onClose(); }}>
        <header className="eh-modal-header">
          <div>
            <p className="eh-eyebrow">COORDINATOR REVIEW</p>
            <h2 id="eh-modal-title">{canAdjudicate ? 'Review extra-hours request' : 'Extra-hours request details'}</h2>
            <p id="eh-modal-description">{canAdjudicate ? 'Check the course breakdown and record your decision.' : 'View the submitted application and its recorded outcome.'}</p>
          </div>
          <button ref={closeButton} type="button" className="eh-icon-button" onClick={onClose} disabled={loading} aria-label="Close review">
            <X size={19} />
          </button>
        </header>

        <div className="eh-modal-content">
          <section aria-label="Extra-hours eligibility checks" className="eh-eligibility">
            <h3>{canAdjudicate ? 'Current eligibility checks' : 'Recorded eligibility checks'}</h3>
            {eligibility ? <>
              <dl className="eh-outcome-grid">
                <div><dt>Standard allowance</dt><dd>{eligibility.standardAllowance} hours</dd></div>
                <div><dt>Assumed ordinary-course hours</dt><dd>{eligibility.plannedOrdinaryHours ?? request.plannedOrdinaryHours ?? 'Not set'} hours</dd></div>
                <div><dt>Requested extra hours</dt><dd>{eligibility.requestedHours} hours</dd></div>
                <div><dt>Other active requests</dt><dd>{eligibility.reservedHours} hours</dd></div>
                <div><dt>Projected term total / maximum</dt><dd>{eligibility.projectedTotalHours} / {eligibility.maxAllowed} hours</dd></div>
                <div><dt>Can graduate within one year</dt><dd>{eligibility.graduatingWithinYear ? 'Yes' : 'Not established'}</dd></div>
              </dl>
              <p>{eligibility.graduationBasis}</p>
              {eligibility.checks.some(check => !check.passed) && <ul className="portal-blocking-checks">{eligibility.checks.filter(check => !check.passed).map(check => <li key={check.key}><strong>Blocked: {check.label}</strong> — {check.message}</li>)}</ul>}
              <details className="portal-detail-section"><summary>{eligibility.checks.filter(check => check.passed).length} checks passed · View checks</summary><ul>{eligibility.checks.filter(check => check.passed).map(check => <li key={check.key}><strong>{check.label}</strong> — {check.message}</li>)}</ul></details>
              {canAdjudicate && <p>These checks are repeated when the decision is saved. Approval does not activate courses before payment or confirmed deferral.</p>}
            </> : <p>This older request has no recorded eligibility assessment.</p>}
          </section>
          <section className="eh-request-person" aria-label="Request information">
            <div>
              <span>Student</span>
              <strong>{request.student?.fullName || 'Unknown student'}</strong>
              {request.student?.studentId && <small>{request.student.studentId}</small>}
            </div>
            <div>
              <span>Requesting Advisor</span>
              <strong>{request.advisor?.fullName || 'Unknown Advisor'}</strong>
            </div>
            <div>
              <span>Submitted</span>
              <strong>{formatDate(request.createdAt)}</strong>
            </div>
          </section>

          <section className="eh-request-summary" aria-label="Request totals">
            <div><Clock3 size={17} /><span>Requested hours</span><strong>{request.totalRequestedHours ?? 0}h</strong></div>
            <div><CreditCard size={17} /><span>Total cost</span><strong>{formatMoney(request.totalCost || 0)}</strong></div>
          </section>

          <section className="eh-course-section">
            <div className="eh-section-heading">
              <div><h3>Requested courses</h3><p>Review the requested hours and itemized charge.</p></div>
              <span className="eh-course-count">{courses.length} {courses.length === 1 ? 'course' : 'courses'}</span>
            </div>
            <div className="eh-course-table-wrap">
              <table className="eh-course-table">
                <thead><tr><th>Course</th><th>Type</th><th>Hours</th><th>Rate / hour</th><th>Subtotal</th></tr></thead>
                <tbody>
                  {courses.map((course, index) => (
                    <TableDetailRow key={course.course?._id || course.courseCode || index}>
                      <td><strong>{course.courseCode || 'Course'}</strong>{course.courseName && <small>{course.courseName}</small>}</td>
                      <td><span className={`eh-course-type ${course.isRepeated ? 'eh-course-repeat' : ''}`}>{course.isRepeated ? 'Repeated' : 'New'}</span></td>
                      <td>{course.creditHours ?? 0}h<small>{course.extraCreditHours ?? course.creditHours ?? 0} billable hours</small></td>
                      <td>{formatMoney(course.pricePerHour ?? 0)}</td>
                      <td><strong>{formatMoney(course.subtotal ?? 0)}</strong></td>
                    </TableDetailRow>
                  ))}
                </tbody>
                <tfoot><tr><td colSpan="4">Total requested</td><td>{formatMoney(request.totalCost || 0)}</td></tr></tfoot>
              </table>
            </div>
          </section>

          {canAdjudicate ? <form id="eh-decision-form" onSubmit={handleSubmit}>
            <fieldset className="eh-decision-fieldset">
              <legend>Coordinator decision</legend>
              <div className="eh-decision-options">
                <label className={`eh-decision-option eh-decision-approve-option ${decision === 'Approved' ? 'is-selected eh-option-approve' : ''}`}>
                  <input type="radio" name="decision" value="Approved" checked={decision === 'Approved'} onChange={() => setDecision('Approved')} />
                  <span className="eh-option-icon"><Check size={17} /></span>
                  <span className="eh-decision-copy"><strong>Approve request</strong><small>Allow the student to proceed to payment.</small></span>
                  {decision === 'Approved' && <span className="eh-selection-state">Selected</span>}
                </label>
                <label className={`eh-decision-option eh-decision-reject-option ${decision === 'Rejected' ? 'is-selected eh-option-reject' : ''}`}>
                  <input type="radio" name="decision" value="Rejected" checked={decision === 'Rejected'} onChange={() => setDecision('Rejected')} />
                  <span className="eh-option-icon"><X size={17} /></span>
                  <span className="eh-decision-copy"><strong>Reject request</strong><small>Decline the request and explain why.</small></span>
                  {decision === 'Rejected' && <span className="eh-selection-state">Selected</span>}
                </label>
              </div>
            </fieldset>

            <label className="eh-note-label" htmlFor="eh-decision-note">Response note <span>Required</span></label>
            <textarea id="eh-decision-note" value={note} onChange={event => setNote(event.target.value)} maxLength={1000} placeholder="Add the reason for your decision…" rows={3} />
            <div className="eh-note-hint"><span>This note will be included with the decision.</span><span>{note.length}/1000</span></div>
          </form> : (
            <section className="eh-recorded-outcome" aria-label="Recorded decision details">
              <div className="eh-recorded-heading"><h3>Recorded outcome</h3><StatusBadge>{request.coordinatorDecision || 'Not reviewed'}</StatusBadge></div>
              <dl className="eh-outcome-grid">
                <div><dt>Settlement status</dt><dd>{request.settlementStatus || '—'}</dd></div>
                <div><dt>Reviewed by</dt><dd>{request.reviewedBy?.fullName || '—'}</dd></div>
                <div><dt>Reviewed on</dt><dd>{formatDate(request.reviewedAt)}</dd></div>
              </dl>
              <div className="eh-response-note"><span>Coordinator response note</span><p>{request.coordinatorResponseNote?.trim() || 'No response note was recorded.'}</p></div>
            </section>
          )}
          <details className="portal-detail-section"><summary>Request history</summary><ExtraHoursHistory history={request.history} /></details>
        </div>
        {error && <p className="eh-modal-error" role="alert">{error}</p>}
        <footer className="eh-modal-footer">
          {canAdjudicate ? <>
            <button type="button" className="eh-button eh-button-secondary" onClick={onClose} disabled={loading}>Cancel</button>
            <button type="submit" form="eh-decision-form" className="eh-button eh-button-primary" disabled={loading || !decision || !note.trim() || approvalBlocked}>
              {loading ? 'Saving decision…' : 'Submit decision'}
            </button>
          </> : <button type="button" className="eh-button eh-button-primary" onClick={onClose}>Done</button>}
        </footer>
      </section>
      {confirming && <ConfirmDialog title={decision === 'Approved' ? 'Approve extra hours?' : 'Reject extra hours?'} description={`Record this decision for ${request.student?.fullName || 'the student'}? Approval still requires payment or confirmed deferral before courses activate.`} confirmLabel="Confirm decision" destructive={decision === 'Rejected'} busy={loading} onConfirm={saveDecision} onClose={() => setConfirming(false)}><p>{note.trim()}</p>{error && <p role="alert">{error}</p>}</ConfirmDialog>}
    </div>
  );
};

export default ExtraHoursDecisionModal;
