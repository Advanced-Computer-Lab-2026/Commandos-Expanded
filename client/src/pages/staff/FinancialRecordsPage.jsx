import ClickableTableRow from '../../components/common/ClickableTableRow';
import { formatMoney, formatDateTime } from '../../utils/presentation';
import StatusBadge from '../../components/layout/StatusBadge';
import MultiFilterSelect from '../../components/common/MultiFilterSelect';
import RequestFilterToolbar from '../../components/layout/RequestFilterToolbar';
import PageNumbers from '../../components/common/PageNumbers';
import { useEffect, useId, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useSearchParams, useNavigate } from 'react-router-dom';
import { Download, Wallet } from 'lucide-react';
import { listFinancialRecords, exportFinancialRecords } from '../../api/staffFinancialRecordsApi';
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
  const { pathname } = useLocation();
  const requestDetails = /^\/coordinator\/extra-hours-requests\/request\/[^/]+\/?$/.test(pathname);
  return <>
    {!requestDetails && <nav className="financial-tabs" aria-label="Extra hours">
      <NavLink to="/coordinator/extra-hours-requests" end>Requests</NavLink>
      <NavLink to="/coordinator/extra-hours-requests/financial-records">Financial records</NavLink>
    </nav>}
    <Outlet />
  </>;
}

// Search and filters share the URL state and apply automatically.
function Filters({ params, onApply }) {
  const readFilters = source => ({ search: source.get('search') || '', date: source.get('date') || source.get('startDate') || source.get('endDate') || '', settlementOption: source.getAll('settlementOption'), status: source.getAll('status') });
  const [values, setValues] = useState(() => readFilters(params));
  const latest = useRef(values);
  useEffect(() => {
    const restoreFilters = () => {
      const source = new URLSearchParams(window.location.search);
      const next = { search: source.get('search') || '', date: source.get('date') || source.get('startDate') || source.get('endDate') || '', settlementOption: source.getAll('settlementOption'), status: source.getAll('status') };
      latest.current = next;
      setValues(next);
    };
    window.addEventListener('popstate', restoreFilters);
    return () => window.removeEventListener('popstate', restoreFilters);
  }, []);
  const changeFilter = (key, value) => {
    const next = { ...latest.current, [key]: value };
    latest.current = next;
    setValues(next);
    const query = new URLSearchParams();
    if (next.search) query.set('search', next.search);
    if (next.date) query.set('date', next.date);
    next.settlementOption.forEach(item => query.append('settlementOption', item));
    next.status.forEach(item => query.append('status', item));
    onApply(query);
  };
  return <RequestFilterToolbar value={values.search} onSearch={text => changeFilter('search', text)}
    label="Search financial records" placeholder="Student ID, request ID or reference" filterCount={3}>
    <label>Date (Cairo)<input name="date" aria-label="Specific date (Cairo)" type="date" value={values.date} onChange={event => changeFilter('date', event.target.value)} /></label>
    <MultiFilterSelect label="Settlement option" value={values.settlementOption} options={options.map(value => ({ value, label: value }))} onChange={value => changeFilter('settlementOption', value)} />
    <MultiFilterSelect label="Status" value={values.status} options={statuses.map(value => ({ value, label: value }))} onChange={value => changeFilter('status', value)} />
  </RequestFilterToolbar>;
}

export default function FinancialRecordsPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const usesFinancialTabs = ['Administrator', 'Coordinator'].includes(user?.role);
  const [activeTab, setActiveTab] = useState(() => hash.startsWith('#financial-reversal-') ? 'reversals' : 'records');
  const [pendingCount, setPendingCount] = useState();
  const tabId = useId();
  const recordsVisible = !usesFinancialTabs || activeTab === 'records';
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
        {recordsVisible && <div className="audit-export">
          <button type="button" className="secondary audit-export-button" title="Export all financial records matching the applied search and filters" onClick={download} disabled={!data || exporting}>
            <Download size={16} aria-hidden="true" /> {exporting ? 'Preparing CSV…' : 'Export CSV'}
          </button>
          {exportError && <span className="audit-export-status error" role="alert">{exportError}</span>}
        </div>}
        <RefreshButton onClick={() => setReload(value => value + 1)} />
      </div>
      {usesFinancialTabs && <div className="financial-view-tabs" role="tablist" aria-label="Financial record views" onKeyDown={event => {
        const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
        if (!keys.includes(event.key)) return;
        event.preventDefault();
        const next = event.key === 'Home' ? 'records' : event.key === 'End' ? 'reversals' : activeTab === 'records' ? 'reversals' : 'records';
        setActiveTab(next);
        document.getElementById(`${tabId}-${next}-tab`)?.focus();
      }}>
        <button type="button" role="tab" id={`${tabId}-records-tab`} aria-controls={`${tabId}-records-panel`} aria-selected={activeTab === 'records'} tabIndex={activeTab === 'records' ? 0 : -1} onClick={() => setActiveTab('records')}>Financial Records</button>
        <button type="button" role="tab" id={`${tabId}-reversals-tab`} aria-controls={`${tabId}-reversals-panel`} aria-selected={activeTab === 'reversals'} tabIndex={activeTab === 'reversals' ? 0 : -1} onClick={() => setActiveTab('reversals')}>Refunds &amp; Cancellations <span className="financial-pending-count" aria-live="polite">{pendingCount === undefined ? 'Checking pending…' : pendingCount === null ? 'Count unavailable' : `${pendingCount} pending`}</span></button>
      </div>}
      <div className="financial-tab-panel" hidden={!recordsVisible} role={usesFinancialTabs ? 'tabpanel' : undefined} id={`${tabId}-records-panel`} aria-labelledby={usesFinancialTabs ? `${tabId}-records-tab` : undefined}>
      <Filters params={params} onApply={next => { setExportError(''); setParams(next, { replace: true }); }} />
      <section id="financial-record-results" className="data-card audit-card" aria-label="Financial record results">
        {!current ? <PortalState tone="loading" title="Loading financial records" description="Retrieving payments and deferred charges." />
          : current.error ? <PortalState tone="error" title="Financial records couldn’t be loaded" description={current.error} actionLabel="Try again" onAction={() => setReload(value => value + 1)} /> : <>
            <div className="fr-list-heading">
              <span className="fr-list-icon"><Wallet size={20} aria-hidden="true" /></span>
              <div><h2>Financial records</h2></div>
              <span className="fr-list-count">{data.total}</span>
            </div>
            {data.items.length ? <div className="table-scroll audit-table-scroll">
              <table className="audit-history-table portal-financial-table">
                <thead><tr>{['Student / request', 'Amount', 'Settlement', 'Reference / date (Cairo)'].map(label =>
                  <th scope="col" key={label}>{label}</th>)}</tr></thead>
                <tbody>{data.items.map(record => <ClickableTableRow key={record.id} label={`View financial record for ${record.student?.name || 'student'}`} onOpen={() => navigate({ pathname: `${pathname.replace(/\/$/, '')}/${record.id}`, search })}>
                  <td data-label="Student / request"><strong>{record.student?.name || 'Unavailable'}</strong><span className="audit-cell-subtitle">{record.student?.studentId || '—'}</span><span className="audit-cell-subtitle">Request: {record.requestId || '—'}</span></td>
                  <td data-label="Amount">{amount(record.amount)}</td>
                  <td data-label="Settlement">
                    <span>{record.settlementOption}</span>
                    <span className="audit-cell-subtitle"><StatusBadge>{record.status}</StatusBadge></span>
                  </td>
                  <td data-label="Reference / date"><span>{reference(record)}</span><span className="audit-cell-subtitle">{date(record.date)}</span></td>
                </ClickableTableRow>)}</tbody>
              </table>
            </div> : <PortalState tone={params.size ? 'filtered' : 'empty'} title={params.size ? 'No matching financial records' : 'No financial records yet'} description={params.size ? 'Try a different student ID or reference, or clear the filters to see all records.' : 'Payments and confirmed installment deferrals will appear here after a student settles an approved request.'} />}
            {(data.total > (data.limit || 20) || page > 1) && <PageNumbers page={page} total={data.total} limit={data.limit || 20} noun="records" onPage={changePage} />}
          </>}
      </section>
      </div>
      <div className="financial-tab-panel" hidden={usesFinancialTabs && activeTab !== 'reversals'} role={usesFinancialTabs ? 'tabpanel' : undefined} id={`${tabId}-reversals-panel`} aria-labelledby={usesFinancialTabs ? `${tabId}-reversals-tab` : undefined}>
        <FinancialReversalRequests staff revision={reload} onPendingCount={usesFinancialTabs ? setPendingCount : undefined} onDecided={() => setReload(value => value + 1)} />
      </div>
    </div>
  );
}

export { FinancialRecordDetailsPage } from './FinancialRecordDetails';
