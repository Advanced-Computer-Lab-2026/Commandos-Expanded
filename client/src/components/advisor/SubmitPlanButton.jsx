import { useRef, useState } from 'react';
import { submitGraduationPlan } from '../../api/graduationPlanApi';

export default function SubmitPlanButton({ plan, onSuccess, disabled = false }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const inFlight = useRef(false);
  async function submit() {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError('');
    try { const result = await submitGraduationPlan(plan._id, plan.updatedAt); onSuccess?.(result.plan); }
    catch (failure) { setError(failure.response?.data?.message || 'Could not submit the plan.'); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <div><button type="button" className="primary" onClick={submit} disabled={disabled || busy || plan.status !== 'Private Draft'}>
    {busy ? 'Submitting...' : 'Submit saved plan to coordinator'}</button>
    {error && <p role="alert" className="form-error">{error}</p>}</div>;
}
