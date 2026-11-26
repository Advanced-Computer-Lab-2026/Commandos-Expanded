import PaymentDocuments from '../../components/student/PaymentDocuments';
import StudentPageTabs, { StudentTabPanel } from '../../components/student/StudentPageTabs';
import { formatDateTime } from '../../utils/presentation';
import StatusBadge from '../../components/layout/StatusBadge';
import PortalState from '../../components/layout/PortalState';
import { formatMoney } from '../../utils/presentation';
import { useCallback, useEffect, useState } from 'react';
import { getMyExtraHoursSettlements, getMyFinancialHistory, chooseExtraHoursSettlement, payExtraHoursRequest, retryExtraHoursPayment, getStripeAttemptStatus, cancelStripeAttempt } from '../../api/advisingApi';
import '../../components/advising/advising.css';
import './ExtraHoursSettlementPage.css';
import FinancialReversalRequests from '../../components/advising/FinancialReversalRequests';
import ConfirmInstallmentDialog from '../../components/student/ConfirmInstallmentDialog';

const money = formatMoney;

export default function ExtraHoursSettlementPage() {
  const [activeTab, setActiveTab] = useState('request');
  const [requests, setRequests] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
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
              : 'Stripe is still confirming this test payment. Refresh the page in a moment.');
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
  return <div className="advising-content extra-hours-settlement-page">
    <div className="page-heading eh-page-heading"><div><p className="eyebrow">STUDENT WORKSPACE</p><h1>Extra-hours payment</h1>
      <p>Choose when and how to settle an approved extra-hours request.</p></div>
    </div>
    {import.meta.env.DEV && stripeAvailable && <p className="info-strip"><strong>Stripe test mode</strong> · Card details are entered on Stripe; the app marks a request paid only after Stripe confirms it.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {stripeNotice && <p className="info-strip" role="status">{stripeNotice}</p>}
    <StudentPageTabs label="Extra-hours payment sections" selectedTab={activeTab} onTabChange={setActiveTab}>
    <StudentTabPanel name="request" label="Payment Request and Document">
    {loading ? <PortalState tone="loading" compact title="Loading approved requests" /> : requests.length === 0 ? <PortalState title="No payments due" description="Approved extra-hours requests will appear here when they are ready for settlement." /> : <div style={{ display: 'grid', gap: 16 }}>
      {requests.map(request => {
        const id = request.id;
        const waitingChoice = request.settlementStatus === 'Awaiting Payment Choice';
        const canChoose = request.coordinatorDecision === 'Approved' && waitingChoice && !request.paymentChoice;
        const pendingGateway = request.attempts?.some(attempt => attempt.status === 'Pending');
        const canPay = waitingChoice && request.paymentChoice === 'Pay Now' && !pendingGateway;
        const canRetry = request.settlementStatus === 'Failed' && request.paymentChoice === 'Pay Now' && request.settlementOption === 'Payment Gateway' && !pendingGateway;
        return <section id={requests[0] === request ? 'extra-hours-requests' : undefined} className="data-card eh-request-card" key={id}>
          <div className="eh-request-header">
            <div><p className="eh-kicker">EXTRA HOURS REQUEST</p><h2 className="eh-request-title">{request.coordinatorDecision === 'Approved' ? 'Payment request' : 'Request decision'}</h2>
              <p className="eh-summary">{request.term?.name || 'Academic term'} <span>·</span> {money(request.totalCost)} <span>·</span> {request.totalRequestedHours} extra hours</p></div>
            <StatusBadge>{request.coordinatorDecision !== 'Approved' ? request.coordinatorDecision : request.settlementStatus}</StatusBadge>
          </div>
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
          {pendingGateway && <PortalState tone="info" compact title="Awaiting payment confirmation" description="Reload this page to check the result." />}
          {canRetry && <div className="eh-payment-panel eh-payment-methods">
            <PortalState tone="info" compact title="The previous card payment did not complete" description="You can retry the payment with Stripe." />
            <div className="eh-retry-actions">
              <button type="button" className="eh-button eh-button-secondary" disabled={!!busy} onClick={() => askToDefer(request)}>Add to next installment</button>
              {stripeAvailable && <button type="button" className="eh-button eh-button-primary" disabled={!!busy} onClick={() => startStripeCheckout(id)}>Retry card payment</button>}
            </div>
          </div>}
          <StudentPageTabs label={`Payment request details for ${request.term?.name || 'academic term'} (${id})`}>
            <StudentTabPanel name="courses" label="Courses & Charges">
          <ul className="eh-course-list">{request.requestedCourses.map((course, index) => <li key={`${course.courseCode}-${index}`}>
            <strong>{course.courseCode}</strong><span>{course.creditHours} course hours · {course.extraCreditHours ?? course.creditHours} billable hours</span><span>{Number.isFinite(course.pricePerHour) ? `${money(course.pricePerHour)} / hour` : 'Rate not recorded'}</span><span>{money(course.subtotal)}</span>
          </li>)}</ul>
            </StudentTabPanel>
            <StudentTabPanel name="response" label="Coordinator Response">
          {request.coordinatorResponseNote ? <p className="eh-coordinator-note"><strong>Coordinator note</strong>{request.coordinatorResponseNote}</p> : null}
            </StudentTabPanel>
            <StudentTabPanel name="request-history" label="Request History">
          <div className="eh-request-history">
            <p>Submitted: {request.createdAt ? formatDateTime(request.createdAt) : 'Not recorded'}</p>
            <p>Coordinator decision: {request.coordinatorDecision}{request.reviewedAt ? ` · ${formatDateTime(request.reviewedAt)}` : ''}</p>
            <p>Current settlement: {request.coordinatorDecision === 'Approved' ? request.settlementStatus : 'Not available until approval'}</p>
            <ul>{request.attempts?.map(attempt => <li key={`${attempt.attemptNumber}:${attempt.attemptedAt}`}>{formatDateTime(attempt.attemptedAt)} · {attempt.provider} · {attempt.status}{attempt.failureReason ? ` · ${attempt.failureReason}` : ''}</li>)}</ul>
          </div>
          {request.attempts?.length > 0 && <details className="eh-attempt-history"><summary>Payment attempts ({request.attempts.length})</summary><ul>{request.attempts.map(attempt => <li key={attempt.id}><strong>{attempt.provider}</strong> · {attempt.status === 'Completed' ? 'Approved' : attempt.status === 'Failed' ? 'Declined' : attempt.status}{attempt.transactionReference ? ` · ${attempt.transactionReference}` : ''}{attempt.failureReason ? ` · ${attempt.failureReason}` : ''}</li>)}</ul></details>}
            </StudentTabPanel>
            <StudentTabPanel name="documents" label="Payment Documents">
          {request.records?.length > 0 ? <PaymentDocuments records={request.records} onViewReversal={() => setActiveTab('refunds')}
            onReversalSubmitted={() => { setReversalRevision(value => value + 1); return reload(); }} /> : <PortalState compact title="No payment documents available yet" />}
            </StudentTabPanel>
          </StudentPageTabs>

        </section>;
      })}
    </div>}
    </StudentTabPanel>
    <StudentTabPanel name="refunds" label="Refunds & cancellations"><FinancialReversalRequests revision={reversalRevision} /></StudentTabPanel>
    <StudentTabPanel name="history" label="Payment and deferred-charge history">
    {!loading && <section className="data-card eh-history-card" aria-labelledby="financial-history-heading">
      <h2 className="section-title" id="financial-history-heading">Payment and deferred-charge history</h2>
      {!history.length ? <PortalState title="No payment history yet" description="Receipts and deferred charges will appear here after a settlement is recorded." /> : <div className="table-scroll"><table>
        <caption className="sr-only">Your extra-hours payment receipts and deferred charges</caption>
        <thead><tr><th>Date</th><th>Academic term</th><th>Record</th><th>Amount</th><th>Settlement option</th><th>Status</th><th>Reference</th></tr></thead>
        <tbody>{history.map(item => <tr key={item.id}>
          <td>{formatDateTime(item.confirmationDate)}</td>
          <td>{item.term?.name || 'Term unavailable'}</td>
          <td>{item.recordType === 'Payment Receipt' ? 'Payment receipt' : 'Deferred-payment confirmation'}</td>
          <td>{money(item.amount)}</td>
          <td>{item.paymentMethod || item.settlementOption}</td>
          <td>{item.status}</td>
          <td>{item.transactionReference || item.deferredChargeReference || '—'}</td>
        </tr>)}</tbody>
      </table></div>}
    </section>}
    </StudentTabPanel>
    </StudentPageTabs>
    {deferRequest && <ConfirmInstallmentDialog amount={deferRequest.totalCost} busy={!!busy} error={deferError}
      onCancel={() => { if (!busy) setDeferRequest(null); }} onConfirm={confirmDeferral} />}
  </div>;
}
