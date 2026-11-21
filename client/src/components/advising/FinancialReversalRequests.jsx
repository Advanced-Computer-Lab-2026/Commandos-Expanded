import { formatDateTime, formatMoney } from '../../utils/presentation';
import { useEffect, useState } from 'react';
import client from '../../api/axiosClient';
import { useWorkspaceRefresh } from '../layout/useWorkspaceRefresh';
import StatusBadge from '../layout/StatusBadge';
import PortalState from '../layout/PortalState';
import ConfirmDialog from '../layout/ConfirmDialog';
import TableDetailRow from '../layout/TableDetailRow';
import Modal from '../admin/Modal';

export function ReversalRequestForm({ record, onSubmitted }) {
  const [open, setOpen] = useState(false), [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(null);
  const pending = record.pendingReversal || submitted;
  if (!['Completed', 'Deferred'].includes(record.status)) return null;
  if (pending) return <div className="financial-reversal-pending" role="status">
    <span>{record.status === 'Deferred' ? 'Cancellation requested' : 'Refund requested'} · Pending</span>
    <a className="portal-text-action" href={`#financial-reversal-${pending.id}`}>View request</a>
  </div>;
  const label = record.status === 'Deferred' ? 'Request charge cancellation'
    : record.paymentMethod === 'Simulated test-card checkout' ? 'Request test-payment cancellation' : 'Request refund';
  return <div>{!open ? <button type="button" className="secondary" onClick={() => setOpen(true)}>{label}</button>
    : <form onSubmit={async event => {
      event.preventDefault(); setBusy(true); setError('');
      try {
        const { data } = await client.post(`/financial/me/documents/${record.id}/reversal-request`, { reason });
        setSubmitted({ id: data._id, status: 'Pending' }); setOpen(false); setReason('');
        await onSubmitted?.();
      }
      catch (failure) { setError(failure.response?.data?.message || 'The reversal request could not be submitted.'); }
      finally { setBusy(false); }
    }}><label>Reason for reversal<textarea required maxLength={500} value={reason} onChange={event => setReason(event.target.value)} disabled={busy} /></label>
      <button type="submit" disabled={busy || !reason.trim()}>Submit reversal request</button><button type="button" disabled={busy} onClick={() => setOpen(false)}>Keep charge</button>
      {error && <p role="alert">{error}</p>}</form>}</div>;
}

function Review({ request, onDecided }) {
  const [confirming, setConfirming] = useState(null);
  const [note, setNote] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function decide(decision) {
    if (busy || !note.trim()) return;
    setBusy(true); setError('');
    try { await client.post(`/financial/reversal-requests/${request._id}/decision`, { decision, note }); onDecided(); }
    catch (failure) { setError(failure.response?.data?.message || 'The reversal decision could not be saved.'); }
    finally { setBusy(false); }
  }
  return <div className="financial-reversal-review"><label>Reversal response note<textarea required maxLength={500} value={note} onChange={event => setNote(event.target.value)} disabled={busy} /></label>
    <div className="actions"><button type="button" className="primary" disabled={busy || !note.trim()} onClick={() => setConfirming('Approved')}>Approve reversal</button>
    <button type="button" className="secondary" disabled={busy || !note.trim()} onClick={() => setConfirming('Rejected')}>Reject reversal</button></div>{error && <p role="alert">{error}</p>}
    {confirming && <ConfirmDialog title={confirming === 'Approved' ? 'Approve this reversal?' : 'Reject this reversal?'} description={confirming === 'Approved' ? 'The recorded charge will be refunded or cancelled. Review the response note before confirming.' : 'The charge will remain in place. The student will receive your response note.'} confirmLabel="Confirm decision" destructive={confirming === 'Approved'} busy={busy} onConfirm={() => decide(confirming)} onClose={() => setConfirming(null)}><p>{note}</p>{error && <p role="alert">{error}</p>}</ConfirmDialog>}
  </div>;
}

export default function FinancialReversalRequests({ staff = false, revision = 0, onDecided }) {
  const [selectedId, setSelectedId] = useState(null);
  const [refresh, setRefresh] = useState(0), [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    client.get('/financial/reversal-requests', { signal: controller.signal }).then(response => { if (!controller.signal.aborted) setResult({ items: response.data }); })
      .catch(failure => { if (!controller.signal.aborted) setResult({ error: failure.response?.data?.message || 'Could not load financial-reversal requests.' }); });
    return () => controller.abort();
  }, [refresh, revision]);
  const reload = () => { setResult(null); setRefresh(value => value + 1); };
  useWorkspaceRefresh(reload);
  return <section className="portal-secondary-panel" aria-label="Financial-reversal requests">
    <header><div><h2>Refunds & cancellations</h2><p>Student requests to reverse an extra-hours charge.</p></div></header>
    {!result ? <PortalState tone="loading" title="Checking reversal requests" description="Loading the latest refund and cancellation requests." /> : result.error ? <PortalState tone="error" title="Reversal requests couldn’t be loaded" description={result.error} actionLabel="Try again" onAction={reload} /> : !result.items.length ? <PortalState title="No reversal requests" description="Refund and charge-cancellation requests will appear here when a student submits one. No action is needed." />
      : <><div className="table-scroll"><table><thead><tr><th>Student</th><th>Record</th><th>Amount</th><th>Requested (Cairo)</th><th>Status</th></tr></thead><tbody>{result.items.map(request => <TableDetailRow key={request._id} id={`financial-reversal-${request._id}`} onOpen={() => setSelectedId(request._id)}><td>{request.student?.fullName || 'Student'}<small>{request.student?.studentId}</small></td><td>{request.financialRecord?.recordType}</td><td>{formatMoney(request.financialRecord?.amount || 0)}</td><td>{formatDateTime(request.createdAt)}</td><td><StatusBadge>{request.status}</StatusBadge></td></TableDetailRow>)}</tbody></table></div>
      {result.items.filter(request => request._id === selectedId).map(request => <Modal variant="sheet" key={request._id} title="Refund / cancellation request" onClose={() => setSelectedId(null)}><article className="modal-body">
        <h3>{request.student?.fullName} {request.student?.studentId}</h3><p>{request.financialRecord?.recordType} · {formatMoney(request.financialRecord?.amount || 0)} · <StatusBadge>{request.status}</StatusBadge></p>
        <p>Requested: {formatDateTime(request.createdAt)}</p><p>{request.reason}</p>{request.responseNote && <p>Response: {request.responseNote}</p>}
        {staff && request.status === 'Pending' && <Review request={request} onDecided={() => { setSelectedId(null); setResult(null); setRefresh(value => value + 1); onDecided?.(); }} />}
      </article></Modal>)}</>}
  </section>;
}
