import { useEffect, useState } from 'react';
import { addAdvisor, lookupAdvisor } from '../../api/advisorManagementApi';
import { errorMessage } from '../../api/errorMessage';
import ModalShell from './ModalShell';
import * as s from './advisorModalStyles';

const STAFF_EMAIL = /^[a-zA-Z0-9._%+-]+@guc\.edu\.eg$/;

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
      setSubmitError(errorMessage(err, 'Could not add advisor'));
      setSubmitting(false);
    }
  };

  return (
    <ModalShell title="Add advisor" onClose={onClose} busy={submitting}>
      <form onSubmit={handleSubmit}>
        <label htmlFor="advisor-email">Advisor GUC email</label>
        <input
          id="advisor-email"
          style={s.input}
          type="email"
          placeholder="name@guc.edu.eg"
          value={email}
          onChange={handleChange}
          data-autofocus
        />
        {email && !validEmail && <p style={s.errorText}>Enter a valid @guc.edu.eg email</p>}
        {advisor && <p style={s.hintText}>Advisor: <strong style={{ color: 'var(--text-h)' }}>{advisor.fullName}</strong></p>}
        {lookupError && <p style={s.errorText}>{lookupError}</p>}
        {submitError && <p style={s.errorText}>{submitError}</p>}
        <div style={s.actions}>
          <button type="button" style={s.button} onClick={onClose} disabled={submitting}>Cancel</button>
          <button type="submit" style={{ ...s.primaryButton, opacity: canSubmit ? 1 : 0.5 }} disabled={!canSubmit}>
            {submitting ? 'Adding…' : 'Add advisor'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
