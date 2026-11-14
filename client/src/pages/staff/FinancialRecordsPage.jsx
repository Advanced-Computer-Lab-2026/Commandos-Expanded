import { formatMoney, formatDateTime } from '../../utils/presentation';
import StatusBadge from '../../components/layout/StatusBadge';
import MultiFilterSelect from '../../components/common/MultiFilterSelect';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { listFinancialRecords, getFinancialRecord, exportFinancialRecords, reverseFinancialRecord } from '../../api/staffFinancialRecordsApi';
import { useAuth } from '../../context/authSession';
import '../coordinator/scheduleAuditHistory.css';
import './financialRecords.css';
import FinancialReversalRequests from '../../components/advising/FinancialReversalRequests';
import PortalState from '../../components/layout/PortalState';
import RefreshButton from '../../components/layout/RefreshButton';

const options = ['Wallet', 'Payment Gateway', 'Deferred Installment'];
const statuses = ['Completed', 'Deferred', 'Refunded', 'Cancelled'];
const date = formatDateTime;
const amount = value => value == null ? '—' : formatMoney(value);
const reference = record => record.transactionReference || record.deferredChargeReference || '—';

export function CoordinatorExtraHoursTabs() {
  return <>
    <nav className="financial-tabs" aria-label="Extra hours">
      <NavLink to="/coordinator/extra-hours-requests" end>Requests</NavLink>
      <NavLink to="/coordinator/extra-hours-requests/financial-records">Financial records</NavLink>
    </nav>
    <Outlet />
  </>;
}

function Filters({ params, onApply }) {
  const appliedDate = params.get('date') || params.get('startDate') || params.get('endDate') || '';
  const update = (key, value) => {
    const next = new URLSearchParams(params);
    next.delete('page'); next.delete(key);
    const previousDate = params.get('date') || params.get('startDate') || params.get('endDate');
    next.delete('startDate'); next.delete('endDate');
    if (key !== 'date' && previousDate) next.set('date', previousDate);
    if (Array.isArray(value)) value.forEach(item => next.append(key, item));
    else if (value) next.set(key, value);
    onApply(next);
  };
  return (
    <form className="audit-filter-panel financial-filters financial-filters-inline" onSubmit={event => event.preventDefault()}>
      <label className="financial-search">Search
        <input name="search" type="search" maxLength={120} value={params.get('search') || ''} onChange={event => update('search', event.target.value)}
          aria-label="Search by student ID, request ID, transaction reference or deferred charge reference"
          placeholder="Student ID, request ID or reference" />
      </label>
      <label>Date (Cairo)
        <input key={appliedDate} name="date" aria-label="Specific date (Cairo)" aria-describedby="financial-date-hint" type="date" defaultValue={appliedDate}
          onBlur={event => {
            const input = event.currentTarget;
            if (!input.validity.valid || input.validity.badInput) return;
            if (input.value && !/^\d{4}-\d{2}-\d{2}$/.test(input.value)) return;
            if (input.value !== appliedDate) update('date', input.value);
          }}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }} />
      </label>
      <MultiFilterSelect label="Settlement option" value={params.getAll('settlementOption')} options={options.map(value => ({ value, label: value }))} onChange={value => update('settlementOption', value)} />
      <MultiFilterSelect label="Status" value={params.getAll('status')} options={statuses.map(value => ({ value, label: value }))} onChange={value => update('status', value)} />
      <button type="button" className="secondary" onClick={event => { event.currentTarget.form.reset(); onApply(new URLSearchParams()); }}>Clear filters</button>
      <small id="financial-date-hint" className="financial-filter-hint">Date: leave the field or press Enter to apply.</small>
    </form>
  );
}

export default function FinancialRecordsPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const { pathname, search } = useLocation();
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const query = params.toString();
  const requestKey = `${query}:${reload}`;

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => {
    listFinancialRecords(new URLSearchParams(query), controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ key: requestKey, data });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ key: requestKey, error: error.response?.data?.message || 'Financial records could not be loaded.' });
    });
    }, 300);
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [query, requestKey]);

  const current = result?.key === requestKey ? result : null;
  const data = current?.data;
  const page = data?.page || 1;
  const totalPages = Math.max(1, Math.ceil((data?.total || 0) / (data?.limit || 20)));
  function changePage(next) {
    const nextParams = new URLSearchParams(params);
    nextParams.set('page', next);
    setParams(nextParams);
  }
  async function download() {
    setExportError('');
    setExporting(true);
    try {
      const filters = new URLSearchParams(params);
      filters.delete('page');
      const url = URL.createObjectURL(await exportFinancialRecords(filters));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'extra-hours-financial-records.csv';
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError('The CSV could not be downloaded. Please try again.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="schedule-audit-page financial-records">
      <div className="page-heading">
        <div><p className="eyebrow">{user?.role === 'Administrator' ? 'ADMINISTRATION' : 'COORDINATION'}</p>
          <h1>Extra-hours financial records</h1>
          <p>Review payments, deferred charges, and reversals.</p>
        </div>
        <div className="audit-export">
          <button type="button" className="secondary audit-export-button" title="Export all financial records matching the applied search and filters" onClick={download} disabled={!data || exporting}>
            <Download size={16} aria-hidden="true" /> {exporting ? 'Preparing CSV…' : 'Export CSV'}
          </button>
          {exportError && <span className="audit-export-status error" role="alert">{exportError}</span>}
        </div>
        <RefreshButton onClick={() => setReload(value => value + 1)} />
      </div>
      <section id="financial-record-results" className="data-card audit-card" aria-label="Financial record results">
        <Filters params={params} onApply={next => { setExportError(''); setParams(next, { replace: true }); }} />
        {!current ? <PortalState tone="loading" title="Loading financial records" description="Retrieving payments and deferred charges." />
          : current.error ? <PortalState tone="error" title="Financial records couldn’t be loaded" description={current.error} actionLabel="Try again" onAction={() => setReload(value => value + 1)} /> : <>
            <div className="audit-result-count" role="status">{data.total} {data.total === 1 ? 'record' : 'records'} found</div>
            {data.items.length ? <div className="table-scroll audit-table-scroll">
              <table className="audit-history-table portal-financial-table">
                <thead><tr>{['Student / request', 'Amount', 'Settlement', 'Reference / date (Cairo)', 'Details'].map(label =>
                  <th scope="col" key={label}>{label}</th>)}</tr></thead>
                <tbody>{data.items.map(record => <tr key={record.id}>
                  <td data-label="Student / request"><strong>{record.student?.name || 'Unavailable'}</strong><span className="audit-cell-subtitle">{record.student?.studentId || '—'}</span><span className="audit-cell-subtitle">Request: {record.requestId || '—'}</span></td>
                  <td data-label="Amount">{amount(record.amount)}</td>
                  <td data-label="Settlement">
                    <span>{record.settlementOption}</span>
                    <span className="audit-cell-subtitle"><StatusBadge>{record.status}</StatusBadge></span>
                  </td>
                  <td data-label="Reference / date"><span>{reference(record)}</span><span className="audit-cell-subtitle">{date(record.date)}</span></td>
                  <td data-label="Details"><Link to={{ pathname: `${pathname.replace(/\/$/, '')}/${record.id}`, search }} aria-label={`View details for ${reference(record)}`}>View details →</Link></td>
                </tr>)}</tbody>
              </table>
            </div> : <PortalState tone={params.size ? 'filtered' : 'empty'} title={params.size ? 'No matching financial records' : 'No financial records yet'} description={params.size ? 'Try a different student ID or reference, or clear the filters to see all records.' : 'Payments and confirmed installment deferrals will appear here after a student settles an approved request.'} actionLabel={params.size ? 'Clear search and filters' : undefined} onAction={params.size ? () => setParams(new URLSearchParams()) : undefined} />}
            {(totalPages > 1 || page > 1) && <div className="financial-pagination" aria-label="Results pages">
              <button type="button" className="secondary" disabled={page <= 1} onClick={() => changePage(page - 1)}>Previous</button>
              <span>Page {page} of {totalPages}</span>
              <button type="button" className="secondary" disabled={page >= totalPages} onClick={() => changePage(page + 1)}>Next</button>
            </div>}
          </>}
      </section>
      <FinancialReversalRequests staff onDecided={() => setReload(value => value + 1)} />
    </div>
  );
}

export function FinancialRecordDetailsPage() {
  const { id } = useParams();
  const { pathname, search } = useLocation();
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  const [success, setSuccess] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    getFinancialRecord(id, controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ id, data });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ id, error: error.response?.data?.message || 'Financial record could not be loaded.' });
    });
    return () => controller.abort();
  }, [id, revision]);
  const current = result?.id === id ? result : null;
  const record = current?.data;
  return <div className="financial-records">
    <div className="page-heading"><div>
      <p className="eyebrow">EXTRA-HOURS FINANCES</p><h1>Financial record details</h1>
      <Link to={{ pathname: pathname.replace(/\/[^/]+\/?$/, ''), search }}>Back to financial records</Link>
    </div></div>
    <section className="data-card audit-card">
      {!current ? <div className="resource-state" role="status">Loading record…</div>
        : current.error ? <div className="resource-state" role="alert">{current.error}</div>
          : <div className="financial-detail">
            <h2>{record.recordType}</h2>
            <dl>
              {[
                ['Student', record.student?.name], ['Student ID', record.student?.studentId],
                ['Request ID', record.requestId], ['Record ID', record.id], ['Amount', amount(record.amount)],
                ['Status', record.status], ['Settlement option', record.settlementOption],
                ['Transaction reference', record.transactionReference], ['Deferred-charge reference', record.deferredChargeReference],
                ['Date (Cairo)', date(record.date)], ['Payment method', record.paymentMethod],
                ['Installment', record.linkedInstallmentTerm], ['Request status', record.request?.status],
                ['Requested hours', record.request?.hours], ['Academic term', record.request?.term &&
                  `${record.request.term.name} (${record.request.term.academicYear})`],
                ...(record.reversal ? [['Reversed by', record.reversal.by], ['Reversal date', date(record.reversal.date)], ['Reason', record.reversal.reason]] : []),
              ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? '—'}</dd></div>)}
            </dl>
            {record.request?.courses.length > 0 && <><h3>Requested courses</h3>
              <ul>{record.request.courses.map((course, index) => <li key={`${course.courseCode}-${index}`}>
                {course.courseCode} · {course.courseName} · {course.creditHours} course hours · {course.extraCreditHours ?? course.creditHours} billable hours · {amount(course.subtotal)}
              </li>)}</ul></>}
            {success?.id === id && <p role="status">{success.message}</p>}
            {record.reversalAvailability?.action ? (
              <ReversalForm key={id} record={record} onSuccess={message => {
                setSuccess({ id, message });
                setResult(null);
                setRevision(value => value + 1);
              }} />
            ) : !record.reversal && ['Completed', 'Deferred'].includes(record.status) && record.reversalAvailability?.blocked
              && <p className="financial-reversal">{record.reversalAvailability.blocked}</p>}
          </div>}
    </section>
  </div>;
}

function ReversalForm({ record, onSuccess }) {
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const refund = record.reversalAvailability.action === 'refund';
  const simulated = record.reversalAvailability.action === 'cancel-sandbox';
  const action = refund ? 'Cancel request and refund' : simulated ? 'Cancel sandbox payment' : 'Cancel deferred charge';
  return <section className="financial-reversal" aria-label="Reverse charge">
    {!confirming ? <button type="button" className="secondary" onClick={() => setConfirming(true)}>{action}</button> :
      <form onSubmit={async event => {
        event.preventDefault();
        if (saving) return;
        const reason = String(new FormData(event.currentTarget).get('reason')).trim();
        if (!reason) { setError('Enter a reason before confirming.'); return; }
        setSaving(true);
        setError('');
        try {
          await reverseFinancialRecord(record.id, reason);
          onSuccess(refund ? 'The payment was refunded to the student wallet.'
            : simulated ? 'The sandbox payment was cancelled. The wallet balance was not changed.' : 'The deferred charge was cancelled.');
        } catch (failure) {
          setError(failure.response?.data?.message || 'The reversal could not be completed. Refresh the record and try again.');
          setSaving(false);
        }
      }}>
        <h3>Confirm {refund ? 'wallet refund' : simulated ? 'sandbox cancellation' : 'charge cancellation'}</h3>
        <p>{refund ? `${amount(record.amount)} will be credited to the student’s wallet.`
          : simulated ? 'No money was taken during the simulation. The wallet balance will stay the same.'
            : `${amount(record.amount)} will be removed from the next installment. No money will be added to the wallet.`}</p>
        <p>The request will be closed and its unapplied schedule additions and extra hours will be revoked.</p>
        <label>Reason<textarea name="reason" rows={3} maxLength={500} required disabled={saving} /></label>
        {error && <p className="audit-export-status error" role="alert">{error}</p>}
        <div className="audit-filter-actions">
          <button type="submit" disabled={saving}>{saving ? 'Saving…' : action}</button>
          <button type="button" className="secondary" disabled={saving} onClick={() => { setError(''); setConfirming(false); }}>Keep record unchanged</button>
        </div>
      </form>}
  </section>;
}
