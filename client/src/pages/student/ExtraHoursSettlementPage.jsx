import TableDetailRow from '../../components/layout/TableDetailRow';
import { formatDateTime } from '../../utils/presentation';
import StatusBadge from '../../components/layout/StatusBadge';
import PortalState from '../../components/layout/PortalState';
import { formatMoney } from '../../utils/presentation';
import { useCallback, useEffect, useState } from 'react';
import { downloadFinancialDocument, getMyExtraHoursSettlements, getMyFinancialHistory, chooseExtraHoursSettlement, payExtraHoursRequest, retryExtraHoursPayment, getStripeAttemptStatus, cancelStripeAttempt } from '../../api/advisingApi';
import '../../components/advising/advising.css';
import './ExtraHoursSettlementPage.css';
import FinancialReversalRequests, { ReversalRequestForm } from '../../components/advising/FinancialReversalRequests';
import ConfirmInstallmentDialog from '../../components/student/ConfirmInstallmentDialog';
import StudentRecordSections from '../../components/coordinator/StudentRecordSections';
import Modal from '../../components/admin/Modal';

const money = formatMoney;

export default function ExtraHoursSettlementPage() {
  const [requests, setRequests] = useState([]);
  const [selectedRequestId, setSelectedRequestId] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [openDocument, setOpenDocument] = useState('');
  const [reversalRevision, setReversalRevision] = useState(0);
  const [stripeAvailable, setStripeAvailable] = useState(false);
  const [stripeNotice, setStripeNotice] = useState('');
  const [deferRequest, setDeferRequest] = useState(null);
  const [deferError, setDeferError] = useState('');
  const askToDefer = request => { setDeferError(''); setDeferRequest(request); };
  const reload = useCallback(async signal => {
    try {
      const [data, financialHistory] = await Promise.all([getMyExtraHoursSettlements(signal), getMyFinancialHistory(signal)]);
      if (!signal?.aborted) { setRequests(data.requests); setHistory(financialHistory.items); setStripeAvailable(data.stripeConfigured); setError(''); }
    } catch (failure) {
      if (!signal?.aborted) setError(failure.response?.data?.message || 'Could not load approved extra-hours requests.');
    } finally { if (!signal?.aborted) setLoading(false); }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    // reload updates state only after its asynchronous API requests settle.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload(controller.signal);
    return () => controller.abort();
  }, [reload]);

  const hasPendingPayment = requests.some(request => request.attempts?.some(attempt => attempt.status === 'Pending'));
  useEffect(() => {
    if (!hasPendingPayment || busy) return;
    const controller = new AbortController();
    const check = () => { if (!document.hidden) void reload(controller.signal); };
    const timer = window.setInterval(check, 10000);
    window.addEventListener('focus', check);
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener('focus', check); };
  }, [hasPendingPayment, busy, reload]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const flow = params.get('stripe');
    const attemptId = params.get('stripe_attempt');
    if (!['success', 'cancelled'].includes(flow) || !attemptId) return undefined;
    let active = true;
    const cleanReturnUrl = () => {
      params.delete('stripe'); params.delete('stripe_attempt'); params.delete('session_id');
      const query = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
    };
    const inspectReturn = async () => {
      try {
        if (flow === 'cancelled') {
          const result = await cancelStripeAttempt(attemptId);
          await reload();
          if (active) setStripeNotice(result.status === 'Completed'
            ? 'Stripe confirmed your payment.'
            : result.status === 'Failed' ? `Stripe declined the payment: ${result.failureReason || 'try another test card.'}` : 'Stripe checkout was cancelled. You were not charged.');
        } else {
          let result;
          for (let index = 0; index < 12 && active; index += 1) {
            result = await getStripeAttemptStatus(attemptId);
            if (result.status !== 'Pending') break;
            await new Promise(resolve => window.setTimeout(resolve, 1500));
          }
          await reload();
          if (active) setStripeNotice(result?.status === 'Completed'
            ? 'Stripe confirmed your payment. The approved courses are now in your schedule.'
            : result?.status === 'Failed' ? `Stripe declined the payment: ${result.failureReason || 'try another test card.'}`
              : 'Stripe is still confirming this test payment. Confirmation may take a moment.');
        }
      } catch (failure) {
        if (active) setError(failure.response?.data?.message || 'Could not confirm the Stripe test payment.');
      } finally { if (active) cleanReturnUrl(); }
    };
    inspectReturn();
    return () => { active = false; };
  }, [reload]);

  const run = async (key, action) => {
    setBusy(key); setError('');
    try { await action(); await reload(); }
    catch (failure) { setError(failure.response?.data?.message || 'The settlement action could not be completed.'); }
    finally { setBusy(''); }
  };
  const startStripeCheckout = async id => {
    if (busy) return;
    setBusy(id); setError(''); setStripeNotice('');
    try {
      const request = requests.find(item => item.id === id);
      const result = request?.settlementStatus === 'Failed'
        ? await retryExtraHoursPayment(id, 'Stripe')
        : await payExtraHoursRequest(id, 'Stripe');
      window.location.assign(result.checkoutUrl);
    } catch (failure) {
      setError(failure.response?.data?.message || 'Could not open Stripe test checkout.');
      setBusy('');
    }
  };
  const confirmDeferral = async () => {
    if (!deferRequest || busy) return;
    setBusy(deferRequest.id); setDeferError('');
    try {
      await chooseExtraHoursSettlement(deferRequest.id, 'Defer');
      setDeferRequest(null);
      await reload();
    } catch (failure) { setDeferError(failure.response?.data?.message || 'Could not add this charge to your next installment.'); }
    finally { setBusy(''); }
  };
  return <div className="advising-content extra-hours-settlement-page student-record-page">
    <div className="page-heading eh-page-heading"><div><p className="eyebrow">STUDENT WORKSPACE</p><h1>Extra-hours payment</h1>
      <p>Choose when and how to settle an approved extra-hours request.</p></div>

    </div>
    {import.meta.env.DEV && stripeAvailable && <p className="info-strip"><strong>Stripe test mode</strong> · Card details are entered on Stripe; the app marks a request paid only after Stripe confirms it.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {stripeNotice && <p className="info-strip" role="status">{stripeNotice}</p>}
    <StudentRecordSections label="Extra-hours settlement workspace" sections={[{ id: 'requests', label: 'Approved requests', content: <>
    {loading ? <p role="status">Loading approved requests…</p> : requests.length === 0 ? <PortalState title="No payments due" description="Approved extra-hours requests will appear here when they are ready for settlement." /> : <div className="settlement-request-list">
      <div className="table-scroll"><table><thead><tr><th>Requested hours</th><th>Cost</th><th>Submitted (Cairo)</th><th>Settlement</th></tr></thead><tbody>{requests.map(request => <TableDetailRow key={request.id} onOpen={() => setSelectedRequestId(request.id)}><td>{request.totalRequestedHours}</td><td>{money(request.totalCost)}</td><td>{formatDateTime(request.createdAt)}</td><td><StatusBadge>{request.settlementStatus}</StatusBadge></td></TableDetailRow>)}</tbody></table></div>
      {requests.filter(request => request.id === selectedRequestId).map(request => {
        const id = request.id;
        const waitingChoice = request.settlementStatus === 'Awaiting Payment Choice';
        const canChoose = request.coordinatorDecision === 'Approved' && waitingChoice && !request.paymentChoice;
        const pendingGateway = request.attempts?.some(attempt => attempt.status === 'Pending');
        const canPay = waitingChoice && request.paymentChoice === 'Pay Now' && !pendingGateway;
        const canRetry = request.settlementStatus === 'Failed' && request.paymentChoice === 'Pay Now' && request.settlementOption === 'Payment Gateway' && !pendingGateway;
        return <Modal variant="workspace" key={id} title="Extra-hours settlement" busy={!!busy} onClose={() => setSelectedRequestId(null)}><section id={requests[0] === request ? 'extra-hours-requests' : undefined} className="data-card eh-request-card" key={id}>
          <div className="eh-request-header">
            <div><p className="eh-kicker">EXTRA HOURS REQUEST</p><h2 className="eh-request-title">{request.coordinatorDecision === 'Approved' ? 'Payment request' : 'Request decision'}</h2>
              <p className="eh-summary">{request.term?.name || 'Academic term'} <span>·</span> {money(request.totalCost)} <span>·</span> {request.totalRequestedHours} extra hours</p></div>
            <StatusBadge>{request.coordinatorDecision !== 'Approved' ? request.coordinatorDecision : request.settlementStatus}</StatusBadge>
          </div>
          <ul className="eh-course-list">{request.requestedCourses.map((course, index) => <li key={`${course.courseCode}-${index}`}>
            <strong>{course.courseCode}</strong><span>{course.creditHours} course hours · {course.extraCreditHours ?? course.creditHours} billable hours</span><span>{Number.isFinite(course.pricePerHour) ? `${money(course.pricePerHour)} / hour` : 'Rate not recorded'}</span><span>{money(course.subtotal)}</span>
          </li>)}</ul>
          {request.coordinatorResponseNote && <p className="eh-coordinator-note"><strong>Coordinator note</strong>{request.coordinatorResponseNote}</p>}
          <details className="eh-payment-panel"><summary>Decision and payment history</summary>
            <p>Submitted: {request.createdAt ? formatDateTime(request.createdAt) : 'Not recorded'}</p>
            <p>Coordinator decision: {request.coordinatorDecision}{request.reviewedAt ? ` · ${formatDateTime(request.reviewedAt)}` : ''}</p>
            <p>Current settlement: {request.coordinatorDecision === 'Approved' ? request.settlementStatus : 'Not available until approval'}</p>
            <ul>{request.attempts?.map(attempt => <li key={`${attempt.attemptNumber}:${attempt.attemptedAt}`}>{formatDateTime(attempt.attemptedAt)} · {attempt.provider} · {attempt.status}{attempt.failureReason ? ` · ${attempt.failureReason}` : ''}</li>)}</ul>
          </details>
          {canChoose && <div className="eh-actions">
            <button type="button" className="eh-button eh-button-primary" disabled={busy === id} onClick={() => run(id, () => chooseExtraHoursSettlement(id, 'Pay Now'))}>Pay now</button>
            <button type="button" className="eh-button eh-button-secondary" disabled={!!busy} onClick={() => askToDefer(request)}>Add to next installment</button>
          </div>}
          {canPay && <div className="eh-payment-panel eh-payment-methods">
            <p>Select a payment method. Successful payment activates the approved courses and extra credit hours.</p>
            <button type="button" className="eh-button eh-button-primary" disabled={busy === id} onClick={() => run(id, () => payExtraHoursRequest(id, 'Wallet'))}>Pay with wallet</button>
            {stripeAvailable && <button type="button" className="eh-button eh-button-secondary" disabled={!!busy} onClick={() => startStripeCheckout(id)}>Pay by card</button>}
            {!stripeAvailable && <p className="eh-card-availability">Card payment is unavailable because Stripe test checkout is not configured on the API.</p>}
            <button type="button" className="eh-button eh-button-secondary" disabled={!!busy} onClick={() => askToDefer(request)}>Add to next installment</button>
          </div>}
          {pendingGateway && <div className="eh-payment-panel"><p role="status">Waiting for gateway confirmation. Payment status is checked automatically.</p></div>}
          {canRetry && <div className="eh-payment-panel eh-payment-methods">
            <p role="status">The previous card payment was declined or cancelled. You can retry with Stripe.</p>
            <div className="eh-retry-actions">
              <button type="button" className="eh-button eh-button-secondary" disabled={!!busy} onClick={() => askToDefer(request)}>Add to next installment</button>
              {stripeAvailable && <button type="button" className="eh-button eh-button-primary" disabled={!!busy} onClick={() => startStripeCheckout(id)}>Retry card payment</button>}
            </div>
          </div>}
          {request.attempts?.length > 0 && <details className="eh-attempt-history"><summary>Payment attempts ({request.attempts.length})</summary><ul>{request.attempts.map(attempt => <li key={attempt.id}><strong>{attempt.provider}</strong> · {attempt.status === 'Completed' ? 'Approved' : attempt.status === 'Failed' ? 'Declined' : attempt.status}{attempt.transactionReference ? ` · ${attempt.transactionReference}` : ''}{attempt.failureReason ? ` · ${attempt.failureReason}` : ''}</li>)}</ul></details>}
          {request.records?.length > 0 && <div className="eh-documents"><h3>Payment documents</h3><ul>{request.records.map(record => ['Refunded', 'Cancelled'].includes(record.status)
            ? <li key={record.id}>{record.recordType} · {record.status} · {money(record.amount)} · {record.transactionReference || record.deferredChargeReference || '—'}</li>
            : <li key={record.id}>
            <span>{record.recordType === 'Payment Receipt' ? 'Paid receipt' : record.recordType === 'Deferred-Payment Confirmation' ? `Deferred payment confirmation · installment ${record.linkedInstallmentTerm} · amount due ${money(record.amount)}` : record.recordType}</span>
            {' · '}<button type="button" className="eh-button eh-button-secondary" aria-expanded={openDocument === record.id}
              onClick={() => setOpenDocument(current => current === record.id ? '' : record.id)}>View</button>
            {' · '}<button type="button" className="eh-button eh-button-secondary" onClick={() => run(record.id, () => downloadFinancialDocument(record.id))}>Download PDF</button>
            {openDocument === record.id && <dl className="detail-grid" style={{ marginTop: 10 }}>
              <div><dt>Document</dt><dd>{record.recordType === 'Payment Receipt' ? 'Paid receipt' : 'Deferred-payment confirmation'}</dd></div>
              <div><dt>Amount</dt><dd>{money(record.amount)}</dd></div>
              <div><dt>Confirmation date</dt><dd>{formatDateTime(record.confirmationDate || record.createdAt)}</dd></div>
              {record.recordType === 'Payment Receipt'
                ? <><div><dt>Payment method</dt><dd>{record.paymentMethod || record.settlementOption}</dd></div><div><dt>Transaction reference</dt><dd>{record.transactionReference}</dd></div></>
                : <><div><dt>Related installment</dt><dd>{record.linkedInstallmentTerm}</dd></div><div><dt>Amount due</dt><dd>{money(record.amount)}</dd></div><div><dt>Deferred charge</dt><dd>{record.deferredChargeReference}</dd></div></>}
            </dl>}
            <ReversalRequestForm key={`${record.id}:${record.pendingReversal?.id || 'none'}`} record={record}
              onSubmitted={() => { setReversalRevision(value => value + 1); return reload(); }} />
          </li>)}</ul></div>}
        </section></Modal>;
      })}
    </div>}
    </> }, { id: 'reversals', label: 'Refunds & cancellations', content: <FinancialReversalRequests revision={reversalRevision} /> }, { id: 'history', label: 'Payment history', content: <>
    {!loading && <section className="data-card eh-history-card" aria-labelledby="financial-history-heading">
      <h2 className="section-title" id="financial-history-heading">Payment and deferred-charge history</h2>
      {!history.length ? <PortalState title="No payment history yet" description="Receipts and deferred charges will appear here after a settlement is recorded." /> : <div className="table-scroll"><table>
        <caption className="sr-only">Your extra-hours payment receipts and deferred charges</caption>
        <thead><tr><th>Date</th><th>Academic term</th><th>Record</th><th>Amount</th><th>Settlement option</th><th>Status</th><th>Reference</th></tr></thead>
        <tbody>{history.map(item => <TableDetailRow key={item.id}>
          <td>{formatDateTime(item.confirmationDate)}</td>
          <td>{item.term?.name || 'Term unavailable'}</td>
          <td>{item.recordType === 'Payment Receipt' ? 'Payment receipt' : 'Deferred-payment confirmation'}</td>
          <td>{money(item.amount)}</td>
          <td>{item.paymentMethod || item.settlementOption}</td>
          <td>{item.status}</td>
          <td>{item.transactionReference || item.deferredChargeReference || '—'}</td>
        </TableDetailRow>)}</tbody>
      </table></div>}
    </section>}
    </> }]} />
    {deferRequest && <ConfirmInstallmentDialog amount={deferRequest.totalCost} busy={!!busy} error={deferError}
      onCancel={() => { if (!busy) setDeferRequest(null); }} onConfirm={confirmDeferral} />}
  </div>;
}
