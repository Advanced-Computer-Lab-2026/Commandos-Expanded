import { useState } from 'react';
import Modal from '../admin/Modal';
import StatusBadge from '../layout/StatusBadge';
import { ReversalRequestForm } from '../advising/FinancialReversalRequests';
import { downloadFinancialDocument } from '../../api/advisingApi';
import { formatDateTime, formatMoney } from '../../utils/presentation';

const documentName = record => record.recordType === 'Payment Receipt' ? 'Paid receipt'
  : record.recordType === 'Deferred-Payment Confirmation' ? 'Deferred-payment confirmation' : record.recordType;
const statusName = record => record.status === 'Completed' ? 'Paid' : record.status;
const downloadable = record => !['Refunded', 'Cancelled'].includes(record.status);

export default function PaymentDocuments({ records, onReversalSubmitted, onViewReversal }) {
  const [viewing, setViewing] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const selected = records.find(record => record.id === viewing?.id);
  function view(record, requestReversal = false) { setError(''); setViewing({id:record.id, requestReversal}); }
  function viewReversal(id) {
    setViewing(null); onViewReversal?.();
    requestAnimationFrame(() => document.getElementById(`financial-reversal-${id}`)?.scrollIntoView({block:'center'}));
  }
  async function download(record) {
    if (busy) return;
    setBusy(record.id); setError('');
    try { await downloadFinancialDocument(record.id); }
    catch (failure) { setError(failure.response?.data?.message || 'Could not download this document.'); }
    finally { setBusy(''); }
  }
  return <section className="payment-documents" aria-label="Payment documents">
    <h3>Payment documents</h3>
    <div className="table-scroll"><table className="payment-documents-table">
      <caption className="sr-only">Payment receipts and deferred-payment confirmations</caption>
      <thead><tr><th>Document</th><th>Amount</th><th>Confirmation date</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>{records.map(record => <tr key={record.id}>
        <td>{documentName(record)}</td><td>{formatMoney(record.amount)}</td>
        <td>{formatDateTime(record.confirmationDate || record.createdAt)}</td>
        <td><StatusBadge>{statusName(record)}</StatusBadge></td>
        <td><div className="payment-document-actions">
          <button type="button" className="secondary" onClick={() => view(record)} aria-label={`View ${documentName(record)} ${record.id}`}>View</button>
          {downloadable(record) && <button type="button" className="primary" disabled={!!busy} onClick={() => download(record)}>{busy === record.id ? 'Downloading...' : 'Download PDF'}</button>}
          <ReversalRequestForm record={record} danger onViewRequest={viewReversal} onOpen={() => view(record, true)} onSubmitted={onReversalSubmitted} />
        </div></td>
      </tr>)}</tbody>
    </table></div>
    {error && !selected && <p role="alert" className="form-error">{error}</p>}
    {selected && <Modal title={documentName(selected)} onClose={() => setViewing(null)} busy={!!busy}>
      <div className="payment-document-dialog">
        <dl className="payment-document-details">
          <div><dt>Document</dt><dd>{documentName(selected)}</dd></div>
          <div><dt>Amount</dt><dd>{formatMoney(selected.amount)}</dd></div>
          <div><dt>Confirmation date</dt><dd>{formatDateTime(selected.confirmationDate || selected.createdAt)}</dd></div>
          <div><dt>Settlement status</dt><dd><StatusBadge>{statusName(selected)}</StatusBadge></dd></div>
          {selected.recordType === 'Payment Receipt' ? <>
            <div><dt>Payment method</dt><dd>{selected.paymentMethod || selected.settlementOption || 'Not recorded'}</dd></div>
            <div><dt>Transaction reference</dt><dd>{selected.transactionReference || 'Not recorded'}</dd></div>
          </> : <>
            <div><dt>Related installment</dt><dd>{selected.linkedInstallmentTerm || 'Not recorded'}</dd></div>
            <div><dt>Amount due</dt><dd>{formatMoney(selected.amount)}</dd></div>
            <div><dt>Deferred-charge reference</dt><dd>{selected.deferredChargeReference || 'Not recorded'}</dd></div>
          </>}
        </dl>
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="payment-document-modal-actions">
          {downloadable(selected) && <button type="button" className="primary" disabled={!!busy} onClick={() => download(selected)}>{busy === selected.id ? 'Downloading...' : 'Download PDF'}</button>}
          <ReversalRequestForm key={`${selected.id}:${viewing.requestReversal}:${selected.pendingReversal?.id || 'none'}`} record={selected} danger onViewRequest={viewReversal} initialOpen={viewing.requestReversal} onSubmitted={onReversalSubmitted} />
        </div>
      </div>
    </Modal>}
  </section>;
}
