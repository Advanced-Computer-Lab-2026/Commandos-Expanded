import { AlertTriangle, Bell, Check, Loader2, Mail } from 'lucide-react';
import Modal from '../admin/Modal';

/* Shown after an advisor was added to / removed from the advising roster: an animated check mark, what happened,
   and whether the notification email went out. */
export default function AdvisorResultDialog({ kind, advisor, student, previousAdvisor, unassignedStudents = 0, cancelledMeetings = 0, emailSent, emailPending, emailSuppressed, onClose }) {
  const added = kind === 'added';
  const assigned = kind === 'assigned';
  const title = assigned ? (previousAdvisor ? 'Advisor reassigned' : 'Advisor assigned') : added ? 'Advisor added' : 'Advisor removed';
  const emailState = emailSent ? 'sent' : emailPending ? 'pending' : emailSuppressed ? 'suppressed' : 'failed';
  const students = unassignedStudents === 1 ? '1 student was' : `${unassignedStudents} students were`;
  return <Modal title={title} onClose={onClose} role="alertdialog" showClose={false} bare>
    <div className="advisor-result">
      <svg className="advisor-result-mark" width="88" height="88" viewBox="0 0 88 88" fill="none" aria-hidden="true">
        <circle className="advisor-result-ring" cx="44" cy="44" r="40" />
        <circle className="advisor-result-circle" cx="44" cy="44" r="34" pathLength="1" />
        <path className="advisor-result-check" d="M29 45L40 56L60 33" pathLength="1" />
      </svg>
      <h2 className="advisor-result-title">{assigned ? `${advisor.fullName} is now assigned to ${student?.fullName}` : `${advisor.fullName} ${added ? 'was added' : 'was removed'}`}</h2>
      <p className="advisor-result-sub">
        {assigned ? `${previousAdvisor ? `Previously assigned to ${previousAdvisor.fullName}. ` : ''}Schedule, requests, plans and advisor history were preserved.` : added ? 'They are now part of the advising roster and can be assigned students.'
          : unassignedStudents > 0 ? `${students} unassigned. Their previous actions stay in the schedule history.` : 'They no longer appear in the advising roster. Their previous actions stay in the schedule history.'}
      </p>
      {!assigned && !added && cancelledMeetings > 0 && <p className="advisor-result-sub">
        {cancelledMeetings === 1 ? 'One meeting was cancelled.' : `${cancelledMeetings} meetings were cancelled.`} Affected students were notified in the portal.
      </p>}
      {assigned ? <p className="advisor-result-email is-sent" role="status"><Check size={15} aria-hidden="true" /><Bell size={15} aria-hidden="true" /> {advisor.fullName} was notified in the app</p>
      : <p className={`advisor-result-email is-${emailState}`} role="status">
        {emailState === 'sent' && <><Check size={15} aria-hidden="true" /><Mail size={15} aria-hidden="true" /> Notification email sent to {advisor.email}</>}
        {emailState === 'pending' && <><Loader2 size={15} className="advisor-result-spin" aria-hidden="true" /> Notification email is still being sent</>}
        {emailState === 'failed' && <><AlertTriangle size={15} aria-hidden="true" /> The notification email could not be sent</>}
        {emailState === 'suppressed' && <><Mail size={15} aria-hidden="true" /> Email skipped: this recipient is not enabled for email delivery.</>}
      </p>}
      <button type="button" className="add-advisor-submit advisor-result-done" onClick={onClose} data-autofocus>Done</button>
    </div>
  </Modal>;
}
