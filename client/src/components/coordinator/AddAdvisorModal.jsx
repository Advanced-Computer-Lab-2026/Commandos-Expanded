import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Mail, UserRoundPlus } from 'lucide-react';
import { addAdvisor, lookupAdvisor } from '../../api/advisorManagementApi';
import { errorMessage } from '../../api/errorMessage';
import ModalShell from './ModalShell';

const STAFF_EMAIL = /^[a-zA-Z0-9._%+-]+@guc\.edu\.eg$/;
const initials = name => (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0].toUpperCase()).join('');

/* Req 11 — add an advisor by GUC email; the advisor's full name appears once the email resolves. */
export default function AddAdvisorModal({ onClose, onAdded, initialEmail = '' }) {
  const [email, setEmail] = useState(initialEmail);
  const [advisor, setAdvisor] = useState(null);
  const [lookupError, setLookupError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const value = email.trim().toLowerCase();
    if (!STAFF_EMAIL.test(value)) return undefined;

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const found = await lookupAdvisor(value);
        if (cancelled) return;
        setAdvisor(found);
        setLookupError(found.isAdvisingActive ? 'This advisor is already in the advising system' : '');
      } catch (err) {
        if (cancelled) return;
        setAdvisor(null);
        setLookupError(errorMessage(err, 'Could not look up this email'));
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [email]);

  const handleChange = (e) => {
    setEmail(e.target.value);
    setAdvisor(null);
    setLookupError('');
    setSubmitError('');
  };

  const validEmail = STAFF_EMAIL.test(email.trim().toLowerCase());
  const canSubmit = validEmail && advisor && !advisor.isAdvisingActive && !submitting;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const result = await addAdvisor(email.trim());
      onAdded(result);
    } catch (err) {
      setSubmitError(err.response ? errorMessage(err, 'Could not add advisor') : 'The server took too long to answer. The advisor may already have been added, so close this window and refresh the page to check.');
      setSubmitting(false);
    }
  };

  const invalid = Boolean(email) && !validEmail;
  return (
    <ModalShell title="Add advisor" subtitle="Bring a colleague into the advising roster with their GUC email." onClose={onClose} busy={submitting}>
      <form className="add-advisor-form" onSubmit={handleSubmit}>
        <div className="add-advisor-hero">
          <span className="add-advisor-badge"><UserRoundPlus size={26} aria-hidden="true" /></span>
          <p>Roster changes notify the advisor automatically, and students can be assigned to them right away.</p>
        </div>

        <label htmlFor="advisor-email">Advisor GUC email</label>
        <div className={`add-advisor-input${invalid ? ' is-invalid' : ''}`}>
          <Mail size={18} aria-hidden="true" />
          <input id="advisor-email" type="email" placeholder="name@guc.edu.eg" value={email} onChange={handleChange} data-autofocus />
        </div>
        {invalid && <p className="add-advisor-error" role="alert">Enter a valid @guc.edu.eg email</p>}

        {advisor && <div className={`add-advisor-found${advisor.isAdvisingActive ? ' is-active' : ''}`} role="status">
          <span className="add-advisor-avatar" aria-hidden="true">{initials(advisor.fullName)}</span>
          <div><strong>{advisor.fullName}</strong><span>{email.trim()}</span></div>
          {advisor.isAdvisingActive
            ? <span className="add-advisor-state is-warning"><AlertTriangle size={14} aria-hidden="true" /> Already in roster</span>
            : <span className="add-advisor-state"><Check size={14} aria-hidden="true" /> Ready to add</span>}
        </div>}
        {lookupError && !advisor?.isAdvisingActive && <p className="add-advisor-error" role="alert">{lookupError}</p>}
        {submitError && <p className="add-advisor-error" role="alert">{submitError}</p>}

        <div className="add-advisor-actions">
          <button type="button" className="add-advisor-cancel" onClick={onClose} disabled={submitting}>Cancel</button>
          <button type="submit" className="add-advisor-submit" disabled={!canSubmit}>
            <UserRoundPlus size={16} aria-hidden="true" /> {submitting ? 'Adding…' : 'Add advisor'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
