import { useEffect, useState } from 'react';
import { lookupAdvisor } from '../../api/advisorManagementApi';
import { errorMessage } from '../../api/errorMessage';
import ModalShell from './ModalShell';
import RemoveAdvisorDialog from './RemoveAdvisorDialog';

const STAFF_EMAIL = /^[a-zA-Z0-9._%+-]+@guc\.edu\.eg$/;
export default function RemoveAdvisorByEmailModal({ onClose, onRemoved }) {
  const [email, setEmail] = useState('');
  const [advisor, setAdvisor] = useState(null);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    const value = email.trim().toLowerCase();
    if (!STAFF_EMAIL.test(value)) return;
    let cancelled = false;
    const timer = setTimeout(() => lookupAdvisor(value).then(found => {
      if (cancelled) return;
      if (found.role && found.role !== 'Advisor') { setError('This account is not an advisor.'); return; }
      if (!found.isAdvisingActive) { setError('This advisor is not in the advising roster.'); return; }
      setAdvisor(found);
    }).catch(err => { if (!cancelled) setError(errorMessage(err, 'Could not find this advisor.')); }), 350);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [email]);
  if (confirming) return <RemoveAdvisorDialog advisor={advisor} onClose={onClose} onRemoved={onRemoved} />;
  return <ModalShell title="Remove advisor by email" onClose={onClose}>
    <form onSubmit={event => { event.preventDefault(); if (advisor) setConfirming(true); }}>
      <label>GUC staff email<input type="email" required value={email} placeholder="advisor@guc.edu.eg"
        onChange={event => { setEmail(event.target.value); setAdvisor(null); setError(''); }} /></label>
      {advisor && <p role="status">{advisor.fullName} — {advisor.email}</p>}
      {error && <p role="alert" className="form-error">{error}</p>}
      <p>Removing an advisor leaves their assigned students unassigned. Their account and previous activity are preserved.</p>
      <button type="button" className="secondary" onClick={onClose}>Cancel</button>
      <button type="submit" className="danger" disabled={!advisor}>Continue to confirmation</button>
    </form>
  </ModalShell>;
}
