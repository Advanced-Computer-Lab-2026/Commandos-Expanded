import { useCallback, useEffect, useState } from 'react';
import { downloadFinancialDocument, getMyExtraHoursSettlements, getMyFinancialHistory, chooseExtraHoursSettlement, payExtraHoursRequest, retryExtraHoursPayment, cancelExtraHoursPayment } from '../../api/advisingApi';
import '../../components/advising/advising.css';
import './ExtraHoursSettlementPage.css';

const money = value => new Intl.NumberFormat('en-EG', { style: 'currency', currency: 'EGP' }).format(value);
const blankCheckout = { phoneNumber: '' };

export default function ExtraHoursSettlementPage() {
  const [requests, setRequests] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [checkoutRequestId, setCheckoutRequestId] = useState('');
  const [checkout, setCheckout] = useState(blankCheckout);
  const [checkoutError, setCheckoutError] = useState('');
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
    setCheckout(blankCheckout);
    setCheckoutError('');
  };
  const finishGatewayAttempt = async event => {
    event.preventDefault();
    const id = checkoutRequestId;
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
            <button type="button" className="eh-button eh-button-secondary" disabled={busy === id} onClick={() => startCheckout(id)}>Continue to payment gateway</button>
          </div>}
          {pendingGateway && <div className="eh-payment-panel"><p role="status">Payment is awaiting confirmation from Paymob. Refresh this page after checkout to see the result.</p><button type="button" className="eh-button eh-button-secondary" onClick={() => reload()} disabled={loading}>Refresh payment status</button></div>}
          {canRetry && <div className="eh-payment-panel">
            <p role="status">The previous payment attempt was declined or cancelled. You can retry through Paymob.</p>
            <button type="button" className="eh-button eh-button-primary" disabled={busy === id} onClick={() => startCheckout(id)}>Retry payment</button>
          </div>}
          {request.attempts?.length > 0 && <div><h3>Payment attempts</h3><ul>{request.attempts.map(attempt => <li key={attempt.id}>{attempt.provider === 'Wallet' ? 'Wallet' : 'Payment provider'} attempt {attempt.attemptNumber}: {attempt.status}{attempt.transactionReference ? ` · ${attempt.transactionReference}` : ''}{attempt.failureReason ? ` · ${attempt.failureReason}` : ''}</li>)}</ul></div>}
          {request.records?.length > 0 && <div className="eh-documents"><h3>Payment documents</h3><ul>{request.records.map(record => <li key={record.id}>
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
        <div className="eh-checkout-heading"><div><p className="eh-kicker">SECURE HOSTED CHECKOUT</p><h2 id="eh-checkout-title">Continue to Paymob</h2></div>
          <span>{money(requests.find(item => item.id === checkoutRequestId)?.totalCost || 0)}</span>
        </div>
        <p className="eh-checkout-notice">You will enter payment details on Paymob. This system records the provider’s verified result and transaction reference only.</p>
        <form className="eh-checkout-form" onSubmit={finishGatewayAttempt}>
          <label>Mobile number for payment receipt<input autoComplete="tel" name="billing-phone" type="tel" required placeholder="+20 1x xxxx xxxx" value={checkout.phoneNumber} onChange={event => setCheckout({ phoneNumber: event.target.value })} /></label>
          {checkoutError && <p className="eh-checkout-error" role="alert">{checkoutError}</p>}
          <button className="eh-button eh-button-primary" type="submit" disabled={busy === checkoutRequestId}>{busy === checkoutRequestId ? 'Connecting…' : `Continue to Paymob · ${money(requests.find(item => item.id === checkoutRequestId)?.totalCost || 0)}`}</button>
          <button className="eh-button eh-button-cancel" type="button" disabled={busy === checkoutRequestId} onClick={cancelCheckout}>Cancel payment</button>
        </form>
        <p className="eh-checkout-footnote">Payment processing and card security are handled by Paymob hosted checkout.</p>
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
