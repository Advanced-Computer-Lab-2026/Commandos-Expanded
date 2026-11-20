import DetailTabs from '../../components/layout/DetailTabs';
import PagedItems from '../../components/layout/PagedItems';
import { formatDateTime } from '../../utils/presentation';
import StatusBadge from '../../components/layout/StatusBadge';
import RefreshButton from '../../components/layout/RefreshButton';
import PortalState from '../../components/layout/PortalState';
import { formatMoney } from '../../utils/presentation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { downloadFinancialDocument, getMyExtraHoursSettlements, getMyFinancialHistory, chooseExtraHoursSettlement, payExtraHoursRequest, retryExtraHoursPayment } from '../../api/advisingApi';
import '../../components/advising/advising.css';
import './ExtraHoursSettlementPage.css';
import FinancialReversalRequests, { ReversalRequestForm } from '../../components/advising/FinancialReversalRequests';
import ConfirmInstallmentDialog from '../../components/student/ConfirmInstallmentDialog';

const money = formatMoney;
const blankCheckout = { cardholder: '', cardNumber: '', expiry: '', securityCode: '' };
const TEST_CARDS = {
  '4242424242424242': 'approved',
  '4000000000009995': 'insufficient_funds',
  '4000000000000002': 'declined',
};
const formatTestCardNumber = value => value.replace(/\D/g, '').slice(0, 16).replace(/(.{4})/g, '$1 ').trim();

export default function ExtraHoursSettlementPage() {
  const [requests, setRequests] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [checkoutRequestId, setCheckoutRequestId] = useState('');
  const checkoutInFlight = useRef(false);
  const [checkout, setCheckout] = useState(blankCheckout);
  const [checkoutError, setCheckoutError] = useState('');
  const [simulationResult, setSimulationResult] = useState('');
  const [simulationReference, setSimulationReference] = useState('');
  const [sandboxReplay, setSandboxReplay] = useState(false);
  const [openDocument, setOpenDocument] = useState('');
  const [reversalRevision, setReversalRevision] = useState(0);
  const [paymobAvailable, setPaymobAvailable] = useState(false);
  const [paymobRequest, setPaymobRequest] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [deferRequest, setDeferRequest] = useState(null);
  const [deferError, setDeferError] = useState('');
  const askToDefer = request => { setDeferError(''); setDeferRequest(request); };
  const reload = useCallback(async signal => {
    try {
      const [data, financialHistory] = await Promise.all([getMyExtraHoursSettlements(signal), getMyFinancialHistory(signal)]);
      if (!signal?.aborted) { setRequests(data.requests); setHistory(financialHistory.items); setPaymobAvailable(data.paymobConfigured); setError(''); }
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

  const run = async (key, action) => {
    setBusy(key); setError('');
    try { await action(); await reload(); }
    catch (failure) { setError(failure.response?.data?.message || 'The settlement action could not be completed.'); }
    finally { setBusy(''); }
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
  const startSimulation = id => {
    const request = requests.find(item => item.id === id);
    setCheckoutRequestId(id);
    setCheckout(blankCheckout);
    setCheckoutError('');
    setSimulationResult('');
    setSimulationReference('');
    setSandboxReplay(request?.settlementStatus === 'Paid'
      && request.records?.some(record => record.recordType === 'Payment Receipt' && record.paymentMethod === 'Simulated test-card checkout'));
  };
  const finishGatewayAttempt = async event => {
    event.preventDefault();
    const id = checkoutRequestId;
    if (!id || checkoutInFlight.current || simulationResult) return;
    const digits = checkout.cardNumber.replace(/\D/g, '');
    const expiry = checkout.expiry.match(/^(\d{2})\/(\d{2})$/);
    const expiryMonth = expiry ? Number(expiry[1]) : 0;
    const expiryYear = expiry ? 2000 + Number(expiry[2]) : 0;
    const now = new Date();
    const isFutureExpiry = expiryMonth >= 1 && expiryMonth <= 12
      && (expiryYear > now.getFullYear() || expiryYear === now.getFullYear() && expiryMonth >= now.getMonth() + 1);
    if (!/^[\p{L}][\p{L} .'-]{1,59}$/u.test(checkout.cardholder.trim()) || !TEST_CARDS[digits] || !isFutureExpiry || !/^\d{3}$/.test(checkout.securityCode)) {
      setCheckoutError('Enter a valid cardholder name, choose a listed test card, use a future MM/YY expiry, and enter a three-digit CVC.');
      return;
    }
    checkoutInFlight.current = true;
    setBusy(id); setCheckoutError('');
    try {
      const request = requests.find(item => item.id === id);
      const result = request?.settlementStatus === 'Failed'
        ? await retryExtraHoursPayment(id, { method: 'Sandbox Gateway', scenario: TEST_CARDS[digits] })
        : await payExtraHoursRequest(id, 'Sandbox Gateway', { scenario: TEST_CARDS[digits] });
      setSimulationReference(result.attempt?.transactionReference || '');
      setSimulationResult(result.attempt?.status === 'Completed' ? 'Approved'
        : result.attempt?.status === 'Cancelled' ? 'Cancelled'
          : result.attempt?.failureReason?.includes('insufficient funds') ? 'Declined: insufficient funds' : 'Declined');
      setCheckout(blankCheckout);
      await reload();
    } catch (failure) {
      setCheckoutError(failure.response?.data?.message || 'The test-card payment could not be completed.');
    } finally { checkoutInFlight.current = false; setBusy(''); }
  };
  const cancelCheckout = () => {
    const id = checkoutRequestId;
    if (!id || checkoutInFlight.current || simulationResult) return;
    checkoutInFlight.current = true;
    setBusy(id); setCheckoutError('');
    const request = requests.find(item => item.id === id);
    const action = request?.settlementStatus === 'Failed'
      ? retryExtraHoursPayment(id, { method: 'Sandbox Gateway', scenario: 'cancelled' })
      : payExtraHoursRequest(id, 'Sandbox Gateway', { scenario: 'cancelled' });
    action.then(async result => {
      setSimulationReference(result.attempt?.transactionReference || '');
      setSimulationResult(result.attempt?.status === 'Cancelled' ? 'Cancelled' : 'Declined');
      await reload();
    }).catch(failure => setCheckoutError(failure.response?.data?.message || 'Could not cancel the test checkout.'))
      .finally(() => { checkoutInFlight.current = false; setBusy(''); });
  };
  const activeRequest = requests.find(item => item.id === checkoutRequestId);
  return <div className="advising-content extra-hours-settlement-page">
    <div className="page-heading eh-page-heading"><div><p className="eyebrow">STUDENT WORKSPACE</p><h1>Extra-hours payment</h1>
      <p>Choose when and how to settle an approved extra-hours request.</p></div>
      <RefreshButton label="Refresh" onClick={() => reload()} disabled={loading} />
    </div>
    {import.meta.env.DEV && <p className="info-strip"><strong>Test mode</strong> · Sandbox card payments use test cards and do not charge real money.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <DetailTabs label="Extra-hours settlement" tabs={[
      { id: 'requests', label: 'Requests & payment', content: <>    {loading ? <p role="status">Loading approved requests…</p> : requests.length === 0 ? <PortalState title="No payments due" description="Approved extra-hours requests will appear here when they are ready for settlement." /> : <div style={{ display: 'grid', gap: 16 }}>
      <PagedItems items={requests} label="Payment request" renderItem={request => {
        const id = request.id;
        const sandboxPaid = request.records?.some(record => record.recordType === 'Payment Receipt' && record.paymentMethod === 'Simulated test-card checkout' && record.status === 'Completed');
        const waitingChoice = request.settlementStatus === 'Awaiting Payment Choice';
        const canChoose = request.coordinatorDecision === 'Approved' && waitingChoice && !request.paymentChoice;
        const pendingGateway = request.attempts?.some(attempt => attempt.status === 'Pending');
        const canPay = waitingChoice && request.paymentChoice === 'Pay Now' && !pendingGateway;
        const canRetry = request.settlementStatus === 'Failed' && request.paymentChoice === 'Pay Now' && request.settlementOption === 'Payment Gateway' && !pendingGateway;
        return <section id={requests[0] === request ? 'extra-hours-requests' : undefined} className="data-card eh-request-card" key={id}>
          <div className="eh-request-header">
            <div><p className="eh-kicker">EXTRA HOURS REQUEST</p><h2 className="eh-request-title">{request.coordinatorDecision === 'Approved' ? 'Payment request' : 'Request decision'}</h2>
              <p className="eh-summary">{request.term?.name || 'Academic term'} <span>·</span> {money(request.totalCost)} <span>·</span> {request.totalRequestedHours} extra hours</p></div>
            <StatusBadge>{request.coordinatorDecision !== 'Approved' ? request.coordinatorDecision : sandboxPaid ? 'Paid · Sandbox' : request.settlementStatus}</StatusBadge>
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
            {paymobAvailable && <button type="button" className="eh-button eh-button-secondary" disabled={!!busy} onClick={() => setPaymobRequest(id)}>Pay with Paymob sandbox</button>}
            {import.meta.env.DEV
              ? <button type="button" className="eh-button eh-button-secondary" disabled={busy === id} onClick={() => startSimulation(id)}>Pay by sandbox card</button>
              : <p className="eh-sandbox-availability">Sandbox card checkout is available in development mode.</p>}
            <button type="button" className="eh-button eh-button-secondary" disabled={!!busy} onClick={() => askToDefer(request)}>Add to next installment</button>
          </div>}
          {pendingGateway && <div className="eh-payment-panel"><p role="status">Payment is awaiting gateway confirmation. Use Refresh at the top of the page to see the result.</p></div>}
          {canRetry && <div className="eh-payment-panel eh-payment-methods">
            <p role="status">The previous payment attempt was declined or cancelled. You can retry the sandbox card checkout.</p>
            <div className="eh-retry-actions">
              {import.meta.env.DEV && <button type="button" className="eh-button eh-button-primary" disabled={busy === id} onClick={() => startSimulation(id)}>Try sandbox card again</button>}
              <button type="button" className="eh-button eh-button-secondary" disabled={!!busy} onClick={() => askToDefer(request)}>Add to next installment</button>
              {paymobAvailable && <button type="button" className="eh-button eh-button-secondary" disabled={!!busy} onClick={() => setPaymobRequest(id)}>Retry Paymob sandbox</button>}
            </div>
          </div>}
          {sandboxPaid && import.meta.env.DEV && <div className="eh-payment-panel eh-payment-methods eh-sandbox-replay-panel">
            <p>This request was paid in sandbox mode. You can run more test outcomes; they won’t change your wallet or add the approved courses again.</p>
            <button type="button" className="eh-button eh-button-secondary" disabled={busy === id} onClick={() => startSimulation(id)}>Run another sandbox test</button>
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
        </section>;
      }} />
    </div>}
</> },
      { id: 'history', label: 'Payment history', content: <>    {!loading && <section className="data-card eh-history-card" aria-labelledby="financial-history-heading">
      <h2 className="section-title" id="financial-history-heading">Payment and deferred-charge history</h2>
      {!history.length ? <PortalState title="No payment history yet" description="Receipts and deferred charges will appear here after a settlement is recorded." /> : <div className="table-scroll"><table>
        <caption className="sr-only">Your extra-hours payment receipts and deferred charges</caption>
        <thead><tr><th>Date</th><th>Academic term</th><th>Record</th><th>Amount</th><th>Settlement option</th><th>Status</th><th>Reference</th></tr></thead>
        <tbody>{history.map(item => <tr key={item.id}>
          <td>{formatDateTime(item.confirmationDate)}</td>
          <td>{item.term?.name || 'Term unavailable'}</td>
          <td>{item.recordType === 'Payment Receipt' ? 'Payment receipt' : 'Deferred-payment confirmation'}</td>
          <td>{money(item.amount)}</td>
          <td>{item.paymentMethod === 'Simulated test-card checkout' ? 'Sandbox card' : item.settlementOption}</td>
          <td>{item.status}{item.paymentMethod === 'Simulated test-card checkout' ? ' · Sandbox' : ''}</td>
          <td>{item.transactionReference || item.deferredChargeReference || '—'}</td>
        </tr>)}</tbody>
      </table></div>}
    </section>}
</> },
      { id: 'reversals', label: 'Reversal requests', content: <FinancialReversalRequests revision={reversalRevision} /> },
    ]} />
    {deferRequest && <ConfirmInstallmentDialog amount={deferRequest.totalCost} busy={!!busy} error={deferError}
      onCancel={() => { if (!busy) setDeferRequest(null); }} onConfirm={confirmDeferral} />}
    {paymobRequest && <section className="data-card" role="dialog" aria-modal="true" aria-label="Paymob billing details">
      <h2>Paymob sandbox checkout</h2><p>Enter your billing phone number. Paymob collects the test-card details on its own page. Refresh payment status after returning; returning alone does not confirm payment.</p>
      <form onSubmit={event => { event.preventDefault(); run(paymobRequest, async () => {
        const request = requests.find(item => item.id === paymobRequest);
        const result = request?.settlementStatus === 'Failed'
          ? await retryExtraHoursPayment(paymobRequest, { method: 'Paymob', phoneNumber })
          : await payExtraHoursRequest(paymobRequest, 'Paymob', { phoneNumber });
        window.location.assign(result.checkoutUrl);
      }); }}>
        <label>Billing phone number<input type="tel" required pattern="\+?[0-9]{10,15}" maxLength={16} value={phoneNumber} onChange={event => setPhoneNumber(event.target.value)} /></label>
        <button type="submit" className="eh-button eh-button-primary" disabled={!!busy}>Continue to Paymob</button><button type="button" className="eh-button eh-button-secondary" disabled={!!busy} onClick={() => setPaymobRequest('')}>Back</button>
      </form>
    </section>}
    {checkoutRequestId && <div className="eh-checkout-backdrop" role="presentation">
      <section className="eh-checkout eh-checkout-sandbox" role="dialog" aria-modal="true" aria-labelledby="eh-checkout-title">
          <div className="eh-sandbox-banner"><span aria-hidden="true">⚠</span> Sandbox mode: no real money moves</div>
          <div className="eh-checkout-heading"><div><p className="eh-kicker">TEST MERCHANT · LOCAL SANDBOX</p><h2 id="eh-checkout-title">{simulationResult ? 'Payment result' : 'Sandbox gateway'}</h2></div>
            {!simulationResult && <span className="eh-merchant-label">Test merchant</span>}
          </div>
          {simulationResult ? <div className={`eh-sandbox-result ${simulationResult === 'Approved' ? 'is-success' : simulationResult === 'Cancelled' ? 'is-cancelled' : 'is-failure'}`} role="status">
            {checkoutError && <p className="eh-checkout-error" role="alert">{checkoutError}</p>}
            <div className="eh-result-icon" aria-hidden="true">{simulationResult === 'Approved' ? '✓' : simulationResult === 'Cancelled' ? '↩' : '×'}</div>
            <h3>{simulationResult === 'Approved' ? 'Payment successful' : simulationResult === 'Cancelled' ? 'Payment cancelled' : 'Payment didn’t go through'}</h3>
            <p className="eh-result-summary">{simulationResult === 'Approved' ? sandboxReplay
              ? `Another sandbox attempt was approved for ${money(activeRequest?.totalCost || 0)}. No real charge was made.`
              : `Paid ${money(activeRequest?.totalCost || 0)} with test card. No real charge was made.`
              : simulationResult === 'Cancelled' ? sandboxReplay
                ? 'This additional attempt was cancelled. Your earlier sandbox payment and applied courses are unchanged.'
                : 'You were not charged. Your approved request is still available.'
                : simulationResult === 'Declined: insufficient funds' ? sandboxReplay
                  ? 'This additional attempt was declined for insufficient funds. Your earlier sandbox payment and applied courses are unchanged.'
                  : 'The test issuer declined this card for insufficient funds. You haven’t been charged.'
                  : sandboxReplay ? 'This additional attempt was declined. Your earlier sandbox payment and applied courses are unchanged.'
                    : 'The test issuer declined this card. You haven’t been charged.'}</p>
            <div className={`eh-result-detail ${simulationResult === 'Approved' ? 'is-success' : 'is-failure'}`}>
              <strong>{simulationResult === 'Approved' ? sandboxReplay ? 'ADDITIONAL TEST PAYMENT APPROVED' : 'NOW APPLIED TO YOUR ACCOUNT'
                : sandboxReplay ? 'PREVIOUS PAYMENT STILL APPLIED' : 'NOT APPLIED'}</strong>
              <dl>
                <div><dt>Extra hours</dt><dd>{sandboxReplay ? 'Already applied · unchanged' : simulationResult === 'Approved' ? `+${activeRequest?.totalRequestedHours || 0} hours` : 'Unchanged'}</dd></div>
                <div><dt>Courses</dt><dd>{sandboxReplay ? 'Already in schedule · unchanged' : simulationResult === 'Approved' ? activeRequest?.requestedCourses?.map(course => course.courseCode).join(', ') : 'Unchanged'}</dd></div>
              </dl>
              {simulationResult !== 'Approved' && !sandboxReplay && <p>Your approved request stays open until payment succeeds.</p>}
            </div>
            {simulationResult === 'Approved' && <div className="eh-result-detail eh-receipt-detail">
              <strong>TEST RECEIPT</strong>
              <dl>
                <div><dt>Reference</dt><dd>{simulationReference || 'Test transaction'}</dd></div>
                <div><dt>Method</dt><dd>Card · Sandbox</dd></div>
                <div><dt>Mode</dt><dd>Sandbox</dd></div>
              </dl>
            </div>}
            <div className="eh-result-actions">
              {simulationResult === 'Approved'
                ? <button type="button" className="eh-button eh-button-primary" onClick={() => setCheckoutRequestId('')}>Back to advising</button>
                : <>
                  <button type="button" className="eh-button eh-button-primary" onClick={() => { setSimulationResult(''); setSimulationReference(''); setCheckout(blankCheckout); setCheckoutError(''); }}>Try again</button>
                  <button type="button" className="eh-button eh-button-cancel" onClick={() => setCheckoutRequestId('')}>Back to request</button>
                </>}
            </div>
          </div> : <>
            <div className="eh-sandbox-request">
              <div className="eh-sandbox-request-heading"><strong>APPROVED REQUEST</strong><span>{activeRequest?.term?.name || 'Current term'}</span></div>
              <div className="eh-sandbox-summary-row"><span>Extra hours</span><strong>{activeRequest?.totalRequestedHours || 0} hours</strong></div>
              <div className="eh-sandbox-summary-row"><span>Courses</span><strong>{activeRequest?.requestedCourses?.map(course => course.courseCode).join(', ') || 'Approved courses'}</strong></div>
              <div className="eh-sandbox-total"><span>Total due now</span><strong>{money(activeRequest?.totalCost || 0)}</strong></div>
            </div>
            <form className="eh-checkout-form eh-sandbox-form" onSubmit={finishGatewayAttempt}>
              <div className="eh-sandbox-card-fields">
                <label>Cardholder name<input autoComplete="off" name="sandbox-cardholder" type="text" required minLength={2} maxLength={60} value={checkout.cardholder} onChange={event => setCheckout(current => ({ ...current, cardholder: event.target.value }))} /></label>
                <label>Card number<input autoComplete="off" inputMode="numeric" name="sandbox-card-number" type="tel" required maxLength={19} placeholder="4242 4242 4242 4242" value={checkout.cardNumber} onChange={event => setCheckout(current => ({ ...current, cardNumber: formatTestCardNumber(event.target.value) }))} /></label>
                <div className="eh-checkout-row">
                  <label>Expiry<input autoComplete="off" inputMode="numeric" name="sandbox-expiry" type="text" required maxLength={5} placeholder="MM/YY" value={checkout.expiry} onChange={event => setCheckout(current => { const digits = event.target.value.replace(/\D/g, '').slice(0, 4); return { ...current, expiry: digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits }; })} /></label>
                  <label>CVC<input autoComplete="off" inputMode="numeric" name="sandbox-cvc" type="password" required maxLength={3} placeholder="123" value={checkout.securityCode} onChange={event => setCheckout(current => ({ ...current, securityCode: event.target.value.replace(/\D/g, '').slice(0, 3) }))} /></label>
                </div>
              </div>
              <div className="eh-test-cards" aria-label="Sandbox test cards">
                <div className="eh-test-cards-heading"><strong>TEST CARDS</strong><span>Choose a card to fill the number</span></div>
                <button type="button" onClick={() => setCheckout(current => ({ ...current, cardNumber: '4242 4242 4242 4242' }))}><span>Approved</span><code>4242 4242 4242 4242</code></button>
                <button type="button" onClick={() => setCheckout(current => ({ ...current, cardNumber: '4000 0000 0000 9995' }))}><span>Insufficient funds</span><code>4000 0000 0000 9995</code></button>
                <button type="button" onClick={() => setCheckout(current => ({ ...current, cardNumber: '4000 0000 0000 0002' }))}><span>Declined</span><code>4000 0000 0000 0002</code></button>
                <p>Use any future expiry date and any three-digit CVC. Card details stay in this browser and are never saved.</p>
              </div>
              {checkoutError && <p className="eh-checkout-error" role="alert">{checkoutError}</p>}
              <div className="eh-sandbox-actions">
                <button className="eh-button eh-button-primary" type="submit" disabled={busy === checkoutRequestId}>{busy === checkoutRequestId ? 'Processing test payment…' : `Pay ${money(activeRequest?.totalCost || 0)}`}</button>
                <button className="eh-button eh-button-cancel" type="button" disabled={busy === checkoutRequestId} onClick={cancelCheckout}>Cancel and return</button>
              </div>
            </form>
          </>}
      </section>
    </div>}
  </div>;
}
