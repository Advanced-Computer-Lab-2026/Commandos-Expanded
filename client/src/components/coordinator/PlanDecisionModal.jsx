import { useState } from 'react';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import Modal from '../admin/Modal';
import { decideGraduationPlan } from '../../api/gradPlanGovernanceApi';
import { errorMessage } from '../../api/errorMessage';
import { displayDate } from '../admin/adminHooks';

function termTitle(term) {
  return `${term.termSeason ?? 'Term'} ${term.academicYear ?? ''}`.trim();
}

export default function PlanDecisionModal({ plan, onClose, onSuccess }) {
  const readOnly = plan.status !== 'Submitted';
  const exitExams = (plan.termsPlan || []).flatMap(term => term.courses || []).filter(course => course.isExitExam);
  const taughtTerms = (plan.termsPlan || []).map(term => ({ ...term, courses: (term.courses || []).filter(course => !course.isExitExam) })).filter(term => term.courses.length);
  const [decision, setDecision] = useState('Accepted');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const review = (event) => {
    event.preventDefault();
    if (!note.trim()) {
      setError('Enter a response note before reviewing this decision.');
      return;
    }
    setError('');
    setConfirming(true);
  };

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await decideGraduationPlan(plan._id, decision, note.trim());
      await onSuccess?.(result.plan);
      onClose();
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to save the graduation plan decision.'));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={readOnly ? "Graduation plan details" : "Graduation plan decision"}
      subtitle={readOnly ? "Recorded submission and Coordinator response. Private draft changes are not shown." : "Review the submitted plan and provide a response note for the Advisor."}
      onClose={onClose}
      busy={busy}
    >
      <form className="plan-decision-form" onSubmit={readOnly ? event => event.preventDefault() : review}>
        <section className="plan-decision-student" aria-label="Student and advisor">
          <div>
            <span>Student</span>
            <strong>{plan.student?.fullName ?? 'Unknown student'}</strong>
            <small>{plan.student?.studentId ?? 'Student ID unavailable'}</small>
          </div>
          <div>
            <span>Advisor</span>
            <strong>{plan.advisor?.fullName ?? 'Unknown advisor'}</strong>
            <small>{plan.advisor?.email ?? ''}</small>
          </div>
          <div>
            <span>Submitted</span>
            <strong>{plan.submittedAt ? displayDate(plan.submittedAt) : 'Date unavailable'}</strong>
          </div>
        </section>

        <section className="plan-decision-terms" aria-label="Graduation plan terms">
          {exitExams.length > 0 && <div className="plan-approved-exams"><h3>Approved exit exam</h3><ul>{exitExams.map((course, index) => <li key={index}>{course.courseCode} · {course.creditHours} credits · No semester placement required</li>)}</ul></div>}
          <h3>Planned terms</h3>
          {plan.snapshotUnavailable ? <p>The earlier submission details were not recorded. The advisor’s current private draft remains private.</p> : !taughtTerms.length ? (
            <p>{exitExams.length ? 'No taught courses require a semester placement.' : 'No planned terms are listed.'}</p>
          ) : (
            <ol>
              {taughtTerms.map((term, index) => (
                <li key={term._id ?? `${term.academicYear}-${term.termSeason}-${index}`}>
                  <div className="plan-decision-term-heading">
                    <strong>{termTitle(term)}</strong>
                    <span>{term.courses.reduce((sum, course) => sum + (course.creditHours || 0), 0)} taught credits</span>
                  </div>
                  {term.courses?.length > 0 ? (
                    <ul>
                      {term.courses.map((course, courseIndex) => (
                        <li key={course._id ?? course.course ?? `${course.courseCode}-${courseIndex}`}>
                          {course.courseCode ?? 'Course'}{course.creditHours != null ? ` · ${course.creditHours} credits` : ''}
                          {course.isExitExam ? ' · Exit exam' : ''}
                        </li>
                      ))}
                    </ul>
                  ) : <p>No courses listed.</p>}
                </li>
              ))}
            </ol>
          )}
        </section>

        {readOnly ? <>
          <section className="plan-recorded-decision" aria-label="Recorded decision">
            <h3>{plan.status}</h3>
            <p>{plan.coordinatorNote || 'No response note recorded.'}</p>
            <p>{plan.reviewedBy?.fullName || 'Coordinator'}{plan.reviewedAt ? ` · ${displayDate(plan.reviewedAt)}` : ''}</p>
          </section>
          <footer className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Close</button></footer>
        </> : <>
        <fieldset className="plan-decision-options" disabled={busy || confirming}>
          <legend>Decision</legend>
          <label className={decision === 'Accepted' ? 'selected accept' : ''}>
            <input
              type="radio"
              name="plan-decision"
              value="Accepted"
              checked={decision === 'Accepted'}
              onChange={() => setDecision('Accepted')}
            />
            <span><CheckCircle2 size={17} /> Accept</span>
            <small>Confirms the student can complete the remaining graduation requirements within one year.</small>
          </label>
          <label className={decision === 'Rejected' ? 'selected reject' : ''}>
            <input
              type="radio"
              name="plan-decision"
              value="Rejected"
              checked={decision === 'Rejected'}
              onChange={() => setDecision('Rejected')}
            />
            <span><XCircle size={17} /> Reject</span>
            <small>Returns the plan to its creating Advisor as a private draft for correction.</small>
          </label>
        </fieldset>

        <label className="plan-decision-note">
          Coordinator response note
          <textarea
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              setError('');
            }}
            maxLength={2000}
            rows={4}
            placeholder="Explain the decision for the Advisor..."
            required
            disabled={busy || confirming}
          />
          <small>{note.trim().length}/2000 characters</small>
        </label>

        {confirming && (
          <div className={`plan-decision-confirmation ${decision === 'Rejected' ? 'reject' : 'accept'}`} role="status">
            <strong>Confirm {decision === 'Accepted' ? 'acceptance' : 'rejection'}?</strong>
            <p>
              {decision === 'Accepted'
                ? 'This plan will be accepted and can no longer be resubmitted.'
                : 'This plan will leave the Coordinator list and return to the Advisor as a private draft.'}
            </p>
            <blockquote>{note.trim()}</blockquote>
          </div>
        )}

        {error && <p className="form-error" role="alert">{error}</p>}

        <footer className="modal-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          {confirming ? (
            <>
              <button type="button" className="secondary" onClick={() => setConfirming(false)} disabled={busy}>
                Back to edit
              </button>
              <button
                type="button"
                className={decision === 'Rejected' ? 'danger' : 'primary'}
                onClick={confirm}
                disabled={busy}
              >
                {busy ? <><Loader2 size={16} className="spin" /> Saving...</> : `Confirm ${decision === 'Accepted' ? 'acceptance' : 'rejection'}`}
              </button>
            </>
          ) : (
            <button type="submit" className="primary" disabled={busy}>
              Review decision
            </button>
          )}
        </footer>
        </>}
      </form>
    </Modal>
  );
}
