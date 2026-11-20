import ClickableRow from '../../components/layout/ClickableRow';
import { formatMoney, formatDateTime } from '../../utils/presentation';
import StatusBadge from '../../components/layout/StatusBadge';
import MultiFilterSelect from '../../components/common/MultiFilterSelect';
import SearchAndFilterBar from '../../components/layout/SearchAndFilterBar';
import ToolbarSearch from '../../components/layout/ToolbarSearch';
import PageNumbers from '../../components/common/PageNumbers';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useSearchParams } from 'react-router-dom';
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
  return <>
    <nav className="financial-tabs" aria-label="Extra hours">
      <NavLink to="/coordinator/extra-hours-requests" end>Requests</NavLink>
      <NavLink to="/coordinator/extra-hours-requests/financial-records">Financial records</NavLink>
    </nav>
    <Outlet />
  </>;
}

// Search + Filters toolbar: the search and the filter choices are applied only with Search / Apply filters.
function Filters({ params, onApply }) {
  const appliedDate = params.get('date') || params.get('startDate') || params.get('endDate') || '';
  const appliedSearch = params.get('search') || '';
  const appliedFilters = { date: appliedDate, settlementOption: params.getAll('settlementOption'), status: params.getAll('status') };
  const [searchText, setSearchText] = useState(appliedSearch);
  const [draft, setDraft] = useState(appliedFilters);
  const withValues = (search, values) => {
    const next = new URLSearchParams();
    if (search) next.set('search', search);
    if (values.date) next.set('date', values.date);
    values.settlementOption.forEach(item => next.append('settlementOption', item));
    values.status.forEach(item => next.append('status', item));
    return next;
  };
  const clearAll = () => { setSearchText(''); setDraft({ date: '', settlementOption: [], status: [] }); onApply(new URLSearchParams()); };
  const filterCount = [appliedDate, appliedFilters.settlementOption.length, appliedFilters.status.length].filter(Boolean).length;
  return <SearchAndFilterBar onMoreFiltersOpen={() => setDraft(appliedFilters)} filterCount={filterCount} filters={[
    { key: 'settlementOption', label: 'Settlement', value: appliedFilters.settlementOption, options: options.map(value => ({ value, label: value })) },
    { key: 'status', label: 'Status', value: appliedFilters.status, options: statuses.map(value => ({ value, label: value })) },
  ]} onFilterChange={(key, value) => { const next = { ...appliedFilters, [key]: value }; setDraft(next); onApply(withValues(appliedSearch, next)); }}
    search={<ToolbarSearch value={searchText} onChange={setSearchText} onSearch={text => onApply(withValues(text, appliedFilters))} active={Boolean(appliedSearch)}
      label="Search financial records" placeholder="Student ID, request ID or reference" maxLength={120} />}>
    <div className="toolbar-filter-panel">
      <form className="toolbar-filter-form" onSubmit={event => { event.preventDefault(); onApply(withValues(appliedSearch, draft)); }}>
        <label>Date (Cairo)
          <input name="date" aria-label="Specific date (Cairo)" type="date" value={draft.date} onChange={event => setDraft(current => ({ ...current, date: event.target.value }))} />
        </label>
        <MultiFilterSelect label="Settlement option" value={draft.settlementOption} options={options.map(value => ({ value, label: value }))} onChange={value => setDraft(current => ({ ...current, settlementOption: value }))} />
        <MultiFilterSelect label="Status" value={draft.status} options={statuses.map(value => ({ value, label: value }))} onChange={value => setDraft(current => ({ ...current, status: value }))} />
        <div className="toolbar-filter-actions">
          <button type="submit" className="primary">Apply filters</button>
          <button type="button" className="secondary" onClick={clearAll}>Clear filters</button>
        </div>
      </form>
    </div>
  </SearchAndFilterBar>;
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
      <Filters params={params} onApply={next => { setExportError(''); setParams(next, { replace: true }); }} />
      <section id="financial-record-results" className="data-card audit-card" aria-label="Financial record results">
        {!current ? <PortalState tone="loading" title="Loading financial records" description="Retrieving payments and deferred charges." />
          : current.error ? <PortalState tone="error" title="Financial records couldn’t be loaded" description={current.error} actionLabel="Try again" onAction={() => setReload(value => value + 1)} /> : <>
            <div className="fr-list-heading">
              <span className="fr-list-icon"><Wallet size={20} aria-hidden="true" /></span>
              <div><h2>Financial records</h2><p role="status">{data.total} {data.total === 1 ? 'record' : 'records'} found</p></div>

            </div>
            {data.items.length ? <div className="table-scroll audit-table-scroll">
              <table className="audit-history-table portal-financial-table">
                <thead><tr>{['Student / request', 'Amount', 'Settlement', 'Reference / date (Cairo)', 'Details'].map(label =>
                  <th scope="col" key={label}>{label}</th>)}</tr></thead>
                <tbody>{data.items.map(record => <ClickableRow key={record.id} to={{ pathname: `${pathname.replace(/\/$/, "")}/${record.id}`, search }} label={`Open financial record ${reference(record)}`}>
                  <td data-label="Student / request"><strong>{record.student?.name || 'Unavailable'}</strong><span className="audit-cell-subtitle">{record.student?.studentId || '—'}</span><span className="audit-cell-subtitle">Request: {record.requestId || '—'}</span></td>
                  <td data-label="Amount">{amount(record.amount)}</td>
                  <td data-label="Settlement">
                    <span>{record.settlementOption}</span>
                    <span className="audit-cell-subtitle"><StatusBadge>{record.status}</StatusBadge></span>
                  </td>
                  <td data-label="Reference / date"><span>{reference(record)}</span><span className="audit-cell-subtitle">{date(record.date)}</span></td>
                  <td data-label="Details"><span className="row-chevron" aria-hidden="true">&rsaquo;</span></td>
                </ClickableRow>)}</tbody>
              </table>
            </div> : <PortalState tone={params.size ? 'filtered' : 'empty'} title={params.size ? 'No matching financial records' : 'No financial records yet'} description={params.size ? 'Try a different student ID or reference, or clear the filters to see all records.' : 'Payments and confirmed installment deferrals will appear here after a student settles an approved request.'} actionLabel={params.size ? 'Clear search and filters' : undefined} onAction={params.size ? () => setParams(new URLSearchParams()) : undefined} />}
            {(data.total > (data.limit || 20) || page > 1) && <PageNumbers page={page} total={data.total} limit={data.limit || 20} noun="records" onPage={changePage} />}
          </>}
      </section>
      <FinancialReversalRequests staff onDecided={() => setReload(value => value + 1)} />
    </div>
  );
}

export { FinancialRecordDetailsPage } from './FinancialRecordDetails';
