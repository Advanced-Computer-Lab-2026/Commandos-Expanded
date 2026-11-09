import { useCallback, useEffect, useState } from 'react';
import { downloadFinancialDocument, getMyExtraHoursSettlements, getMyFinancialHistory, chooseExtraHoursSettlement, payExtraHoursRequest, retryExtraHoursPayment, cancelExtraHoursPayment } from '../../api/advisingApi';
import '../../components/advising/advising.css';
import './ExtraHoursSettlementPage.css';

const money = value => new Intl.NumberFormat('en-EG', { style: 'currency', currency: 'EGP' }).format(value);
const blankCheckout = { phoneNumber: '', cardholder: '', cardNumber: '', expiry: '', securityCode: '', outcome: 'Approved' };

export default function ExtraHoursSettlementPage() {
  const [requests, setRequests] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [checkoutRequestId, setCheckoutRequestId] = useState('');
  const [checkoutMode, setCheckoutMode] = useState('paymob');
  const [checkout, setCheckout] = useState(blankCheckout);
  const [checkoutError, setCheckoutError] = useState('');
  const [simulationResult, setSimulationResult] = useState('');
  const [openDocument, setOpenDocument] = useState('');
  const reload = useCallback(async signal => {
    try {
      const [data, financialHistory] = await Promise.all([getMyExtraHoursSettlements(signal), getMyFinancialHistory(signal)]);
      if (!signal?.aborted) { setRequests(data.requests); setHistory(financialHistory.items); setError(''); }
    } catch (failure) {
      if (!signal?.aborted) setError(failure.response?.data?.message || 'Could not load approved extra-hours requests.');
    } finally { if (!signal?.aborted) setLoading(false); }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    reload(controller.signal);
    return () => controller.abort();
  }, [reload]);

  const run = async (key, action) => {
    setBusy(key); setError('');
    try { await action(); await reload(); }
    catch (failure) { setError(failure.response?.data?.message || 'The settlement action could not be completed.'); }
    finally { setBusy(''); }
  };
  const startCheckout = id => {
    setCheckoutRequestId(id);
    setCheckoutMode('paymob');
    setCheckout(blankCheckout);
    setCheckoutError('');
    setSimulationResult('');
  };
  const startSimulation = id => {
    setCheckoutRequestId(id);
    setCheckoutMode('simulation');
    setCheckout(blankCheckout);
    setCheckoutError('');
    setSimulationResult('');
  };
  const finishGatewayAttempt = async event => {
    event.preventDefault();
    const id = checkoutRequestId;
    if (checkoutMode === 'simulation') {
      const digits = checkout.cardNumber.replace(/\D/g, '');
      if (!checkout.cardholder.trim() || digits.length < 12 || digits.length > 19
        || !/^\d{2}\/\d{2,4}$/.test(checkout.expiry) || !/^\d{3,4}$/.test(checkout.securityCode)) {
        setCheckoutError('Enter sample cardholder, number, expiry (MM/YY), and security-code values to preview checkout.');
        return;
      }
      setCheckoutError('');
      setSimulationResult(checkout.outcome);
      setCheckout(current => ({ ...current, cardholder: '', cardNumber: '', expiry: '', securityCode: '' }));
      return;
    }
    setBusy(id); setCheckoutError('');
    try {
      const request = requests.find(item => item.id === id);
      const result = request?.settlementStatus === 'Failed'
        ? await retryExtraHoursPayment(id, checkout)
        : await payExtraHoursRequest(id, 'Payment Gateway', checkout);
      window.location.assign(result.checkoutUrl);
    } catch (failure) {
      setCheckoutError(failure.response?.data?.message || 'Could not start hosted checkout.');
      setBusy('');
    }
  };
  const cancelCheckout = () => {
    const id = checkoutRequestId;
    if (checkoutMode === 'simulation') {
      setCheckoutRequestId('');
      setCheckout(blankCheckout);
      setCheckoutError('');
      setSimulationResult('');
      return;
    }
    setCheckoutRequestId('');
    setCheckout(blankCheckout);
    setCheckoutError('');
    return run(id, () => cancelExtraHoursPayment(id));
  };
  return <div className="advising-content extra-hours-settlement-page">
    <div className="page-heading eh-page-heading"><div><p className="eyebrow">STUDENT WORKSPACE</p><h1>Extra-hours payment</h1>
      <p>Choose when to settle an approved request. Card details are entered on the payment provider’s hosted checkout.</p></div>
      <button className="eh-button eh-button-secondary" type="button" onClick={() => reload()} disabled={loading}>Refresh</button>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {loading ? <p role="status">Loading approved requests…</p> : requests.length === 0 ? <section className="data-card"><p>No approved extra-hours requests are awaiting settlement.</p></section> : <div style={{ display: 'grid', gap: 16 }}>
      {requests.map(request => {
        const id = request.id;
        const waitingChoice = request.settlementStatus === 'Awaiting Payment Choice';
        const canChoose = waitingChoice && !request.paymentChoice;
        const pendingGateway = request.attempts?.some(attempt => attempt.provider === 'Paymob' && attempt.status === 'Pending');
        const canPay = waitingChoice && request.paymentChoice === 'Pay Now' && !pendingGateway;
        const canRetry = request.settlementStatus === 'Failed' && request.paymentChoice === 'Pay Now' && request.settlementOption === 'Payment Gateway';
        return <section className="data-card eh-request-card" key={id}>
          <div className="eh-request-header">
            <div><p className="eh-kicker">APPROVED EXTRA HOURS</p><h2 className="eh-request-title">Payment request</h2>
              <p className="eh-summary">{request.term?.name || 'Academic term'} <span>·</span> {money(request.totalCost)} <span>·</span> {request.totalRequestedHours} extra hours</p></div>
            <span className={`eh-status eh-status-${request.settlementStatus.toLowerCase().replaceAll(' ', '-')}`}>{request.settlementStatus}</span>
          </div>
          <ul className="eh-course-list">{request.requestedCourses.map((course, index) => <li key={`${course.courseCode}-${index}`}>
            <strong>{course.courseCode}</strong><span>{course.creditHours} hours</span><span>{money(course.subtotal)}</span>
          </li>)}</ul>
          {request.coordinatorResponseNote && <p className="eh-coordinator-note"><strong>Coordinator note</strong>{request.coordinatorResponseNote}</p>}
          {canChoose && <div className="eh-actions">
            <button type="button" className="eh-button eh-button-primary" disabled={busy === id} onClick={() => run(id, () => chooseExtraHoursSettlement(id, 'Pay Now'))}>Pay now</button>
            <button type="button" className="eh-button eh-button-secondary" disabled={busy === id} onClick={() => run(id, () => chooseExtraHoursSettlement(id, 'Defer'))}>Add to next installment</button>
          </div>}
          {canPay && <div className="eh-payment-panel">
            <p>Select a payment method. Successful payment activates the approved courses and extra credit hours.</p>
            <button type="button" className="eh-button eh-button-primary" disabled={busy === id} onClick={() => run(id, () => payExtraHoursRequest(id, 'Wallet'))}>Pay with wallet</button>
            <button type="button" className="eh-button eh-button-secondary" disabled={busy === id}
              onClick={() => import.meta.env.DEV ? startSimulation(id) : startCheckout(id)}>
              {import.meta.env.DEV ? 'Simulate gateway payment' : 'Continue to payment gateway'}
            </button>
            {import.meta.env.DEV && <details className="eh-live-gateway-help">
              <summary>Use actual Paymob Test checkout</summary>
              <p>This contacts Paymob and requires Test credentials plus a public HTTPS callback URL. Configure them using <code>server/PAYMENT_SANDBOX_SETUP.md</code>.</p>
              <button type="button" className="eh-button eh-button-secondary" onClick={() => startCheckout(id)}>Open hosted Paymob checkout</button>
            </details>}
          </div>}
          {pendingGateway && <div className="eh-payment-panel"><p role="status">Payment is awaiting confirmation from Paymob. Refresh this page after checkout to see the result.</p><button type="button" className="eh-button eh-button-secondary" onClick={() => reload()} disabled={loading}>Refresh payment status</button></div>}
          {canRetry && <div className="eh-payment-panel">
            <p role="status">The previous payment attempt was declined or cancelled. You can retry through Paymob.</p>
            <button type="button" className="eh-button eh-button-primary" disabled={busy === id}
              onClick={() => import.meta.env.DEV ? startSimulation(id) : startCheckout(id)}>
              {import.meta.env.DEV ? 'Simulate gateway payment' : 'Retry payment'}
            </button>
            {import.meta.env.DEV && <details className="eh-live-gateway-help">
              <summary>Retry using actual Paymob Test checkout</summary>
              <button type="button" className="eh-button eh-button-secondary" onClick={() => startCheckout(id)}>Open hosted Paymob checkout</button>
            </details>}
          </div>}
          {request.attempts?.length > 0 && <div><h3>Payment attempts</h3><ul>{request.attempts.map(attempt => <li key={attempt.id}>{attempt.provider === 'Wallet' ? 'Wallet' : 'Payment provider'} attempt {attempt.attemptNumber}: {attempt.status}{attempt.transactionReference ? ` · ${attempt.transactionReference}` : ''}{attempt.failureReason ? ` · ${attempt.failureReason}` : ''}</li>)}</ul></div>}
          {request.records?.length > 0 && <div className="eh-documents"><h3>Payment documents</h3><ul>{request.records.map(record =>
            ['Refunded', 'Cancelled'].includes(record.status) ? <li key={record.id}>
              {record.recordType} · {record.status} · {money(record.amount)} · {record.transactionReference || record.deferredChargeReference || '—'}
            </li> : <li key={record.id}>
            <span>{record.recordType === 'Payment Receipt' ? 'Paid receipt' : record.recordType === 'Deferred-Payment Confirmation' ? `Deferred payment confirmation · installment ${record.linkedInstallmentTerm} · amount due ${money(record.amount)}` : record.recordType}</span>
            {' · '}<button type="button" className="eh-button eh-button-secondary" aria-expanded={openDocument === record.id}
              onClick={() => setOpenDocument(current => current === record.id ? '' : record.id)}>View</button>
            {' · '}<button type="button" className="eh-button eh-button-secondary" onClick={() => run(record.id, () => downloadFinancialDocument(record.id))}>Download PDF</button>
            {openDocument === record.id && <dl className="detail-grid" style={{ marginTop: 10 }}>
              <div><dt>Document</dt><dd>{record.recordType === 'Payment Receipt' ? 'Paid receipt' : 'Deferred-payment confirmation'}</dd></div>
              <div><dt>Amount</dt><dd>{money(record.amount)}</dd></div>
              <div><dt>Confirmation date</dt><dd>{new Date(record.confirmationDate || record.createdAt).toLocaleString()}</dd></div>
              {record.recordType === 'Payment Receipt'
                ? <><div><dt>Payment method</dt><dd>{record.paymentMethod || record.settlementOption}</dd></div><div><dt>Transaction reference</dt><dd>{record.transactionReference}</dd></div></>
                : <><div><dt>Related installment</dt><dd>{record.linkedInstallmentTerm}</dd></div><div><dt>Amount due</dt><dd>{money(record.amount)}</dd></div><div><dt>Deferred charge</dt><dd>{record.deferredChargeReference}</dd></div></>}
            </dl>}
          </li>)}</ul></div>}
        </section>;
      })}
    </div>}
    {checkoutRequestId && <div className="eh-checkout-backdrop" role="presentation" onMouseDown={event => {
      if (event.target === event.currentTarget) cancelCheckout();
    }}>
      <section className="eh-checkout" role="dialog" aria-modal="true" aria-labelledby="eh-checkout-title">
        <div className="eh-checkout-heading"><div><p className="eh-kicker">{checkoutMode === 'simulation' ? 'LOCAL PREVIEW · NO PAYMENT' : 'SECURE HOSTED CHECKOUT'}</p><h2 id="eh-checkout-title">{checkoutMode === 'simulation' ? 'Preview gateway outcome' : 'Continue to Paymob'}</h2></div>
          <span>{money(requests.find(item => item.id === checkoutRequestId)?.totalCost || 0)}</span>
        </div>
        {checkoutMode === 'simulation' ? <p className="eh-checkout-notice"><strong>Preview only:</strong> Use sample values only, never a real card. This form never contacts Paymob, sends card data to the server, changes your wallet or schedule, or creates a payment attempt. It only previews the result screen.</p>
          : <p className="eh-checkout-notice"><strong>What this does:</strong> This opens Paymob's hosted Test checkout. Paymob simulates approval, decline, or cancellation without moving real money. The app activates the courses only after Paymob confirms success; card details stay on Paymob.</p>}
        {checkoutMode === 'paymob' && <details className="eh-checkout-help" open={Boolean(checkoutError)}>
          <summary>How do I test it?</summary>
          <ol>
            <li>Configure Paymob's Test Secret Key, Public Key, HMAC Secret, and card Integration ID in <code>server/.env</code>.</li>
            <li>Set <code>APP_URL</code> to a public HTTPS address for this API so Paymob can send its result back.</li>
            <li>Restart the server, then continue. Use the test payment details from your Paymob dashboard.</li>
          </ol>
          <p>See <code>server/PAYMENT_SANDBOX_SETUP.md</code> for setup steps. This app never stores card numbers or CVVs.</p>
        </details>}
        {simulationResult ? <div className={`eh-simulation-result eh-simulation-${simulationResult.toLowerCase().replaceAll(/[^a-z]+/g, '-')}`} role="status">
          <strong>{simulationResult === 'Approved' ? 'Payment approved · simulation' : simulationResult === 'Cancelled' ? 'Payment cancelled · simulation' : 'Payment declined · simulation'}</strong>
          <p>{simulationResult === 'Approved' ? 'This previews the success message only. No payment was taken, recorded, or applied to the schedule.'
            : simulationResult === 'Cancelled' ? 'This previews a cancelled checkout. No payment attempt was recorded.'
              : `This previews a declined checkout (${simulationResult.toLowerCase()}). No payment attempt was recorded.`}</p>
          <button type="button" className="eh-button eh-button-secondary" onClick={() => { setSimulationResult(''); setCheckout(blankCheckout); }}>Preview another result</button>
        </div> : <form className="eh-checkout-form" onSubmit={finishGatewayAttempt}>
          {checkoutMode === 'simulation' ? <>
            <label>Preview result<select value={checkout.outcome} onChange={event => setCheckout(current => ({ ...current, outcome: event.target.value }))}>
              <option>Approved</option><option>Declined: insufficient funds</option><option>Declined: issuer rejected</option><option>Cancelled</option>
            </select></label>
            <label>Cardholder name<input autoComplete="off" name="preview-cardholder" value={checkout.cardholder} onChange={event => setCheckout(current => ({ ...current, cardholder: event.target.value }))} /></label>
            <label>Sample card number<input autoComplete="off" inputMode="numeric" name="preview-card-number" value={checkout.cardNumber} onChange={event => setCheckout(current => ({ ...current, cardNumber: event.target.value }))} /></label>
            <div className="eh-checkout-row">
              <label>Expiry<input autoComplete="off" name="preview-card-expiry" placeholder="MM/YY" value={checkout.expiry} onChange={event => setCheckout(current => ({ ...current, expiry: event.target.value }))} /></label>
              <label>Security code<input autoComplete="off" inputMode="numeric" name="preview-card-security-code" value={checkout.securityCode} onChange={event => setCheckout(current => ({ ...current, securityCode: event.target.value }))} /></label>
            </div>
          </> : <label>Mobile number for payment receipt<input autoComplete="tel" name="billing-phone" type="tel" required placeholder="+20 1x xxxx xxxx" value={checkout.phoneNumber} onChange={event => setCheckout(current => ({ ...current, phoneNumber: event.target.value }))} /></label>}
          {checkoutError && <p className="eh-checkout-error" role="alert">{checkoutError}</p>}
          <button className="eh-button eh-button-primary" type="submit" disabled={checkoutMode === 'paymob' && busy === checkoutRequestId}>{checkoutMode === 'simulation' ? 'Preview selected outcome' : busy === checkoutRequestId ? 'Connecting…' : `Continue to Paymob · ${money(requests.find(item => item.id === checkoutRequestId)?.totalCost || 0)}`}</button>
          <button className="eh-button eh-button-cancel" type="button" disabled={busy === checkoutRequestId} onClick={cancelCheckout}>{checkoutMode === 'simulation' ? 'Close preview' : 'Cancel payment'}</button>
        </form>}
        {checkoutMode === 'paymob' && <p className="eh-checkout-footnote">Payment processing and card security are handled by Paymob hosted checkout.</p>}
      </section>
    </div>}
    {!loading && <section className="data-card eh-history-card" aria-labelledby="financial-history-heading">
      <h2 className="section-title" id="financial-history-heading">Payment and deferred-charge history</h2>
      {!history.length ? <p>No payment or deferred-charge history is recorded.</p> : <div className="table-scroll"><table>
        <caption className="sr-only">Your extra-hours payment receipts and deferred charges</caption>
        <thead><tr><th>Date</th><th>Academic term</th><th>Record</th><th>Amount</th><th>Settlement option</th><th>Status</th><th>Reference</th></tr></thead>
        <tbody>{history.map(item => <tr key={item.id}>
          <td>{new Date(item.confirmationDate).toLocaleString()}</td>
          <td>{item.term?.name || 'Term unavailable'}</td>
          <td>{item.recordType === 'Payment Receipt' ? 'Payment receipt' : 'Deferred-payment confirmation'}</td>
          <td>{money(item.amount)}</td>
          <td>{item.settlementOption}</td>
          <td>{item.status}</td>
          <td>{item.transactionReference || item.deferredChargeReference || '—'}</td>
        </tr>)}</tbody>
      </table></div>}
    </section>}
  </div>;
}
