import StatusBadge from '../../components/layout/StatusBadge';
import RecordInspector from '../../components/layout/RecordInspector';
import FilterDisclosure from '../../components/layout/FilterDisclosure';
import { formatDateTime } from '../../utils/presentation';
import PortalSelect from '../../components/common/PortalSelect';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Clock3, FileClock } from 'lucide-react';
import { getScheduleAudit } from '../../api/scheduleAuditApi';
import AuditHistoryFilters from '../../components/coordinator/AuditHistoryFilters';
import AuditHistorySearchBar from '../../components/coordinator/AuditHistorySearchBar';
import ExportAuditCsvButton from '../../components/coordinator/ExportAuditCsvButton';
import { useAuth } from '../../context/authSession';
import './scheduleAuditHistory.css';

const PAGE_SIZE = 20;
const EMPTY_FILTERS = { action: '', startDate: '', endDate: '' };


export default function ScheduleAuditHistoryPage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const studentId = params.get('studentId') || '';
  const [selectedRecord,setSelectedRecord] = useState(null);
  const [historyType,setHistoryType] = useState('processing');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    getScheduleAudit({ ...appliedFilters, search: appliedSearch, studentId, historyType, page, limit: PAGE_SIZE }, controller.signal)
      .then(result => {
        setData(result);
        setError('');
      })
      .catch(requestError => {
        if (requestError.name !== 'CanceledError' && requestError.code !== 'ERR_CANCELED') {
          setError(requestError.response?.data?.message || 'Unable to load schedule audit history.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [appliedFilters, appliedSearch, page, reloadKey, studentId, historyType]);

  function updateFilter(key, value) {
    setFilters(current => ({ ...current, [key]: value }));
  }

  function applyFilters() {
    setLoading(true);
    setError('');
    setPage(1);
    setAppliedFilters({ ...filters });
  }

  function applySearch(value) {
    setLoading(true);
    setError('');
    setPage(1);
    if (value === appliedSearch && page === 1) setReloadKey(current => current + 1);
    setAppliedSearch(value);
  }

  function clearFilters() {
    setLoading(true);
    setError('');
    setFilters({ ...EMPTY_FILTERS });
    setSearch('');
    setAppliedSearch('');
    setAppliedFilters({ ...EMPTY_FILTERS });
    setPage(1);
  }

  function changePage(nextPage) {
    setLoading(true);
    setError('');
    setPage(nextPage);
  }

  function retry() {
    setLoading(true);
    setError('');
    setReloadKey(value => value + 1);
  }

  const totalPages = Math.max(1, Math.ceil((data?.total || 0) / PAGE_SIZE));

  return (
    <div className="schedule-audit-page schedule-audit-history">
      <div className="page-heading">
        <div>
          <p className="eyebrow">{user?.role === 'Administrator' ? 'ADMINISTRATION' : 'COORDINATION MANAGEMENT'}</p>
          <h1>{studentId ? 'Student processing history' : 'Schedule audit history'}</h1>
          <p>Review recorded schedule activity, who performed it, and when it happened.</p>
          {studentId && <Link to={`/coordinator/students/${studentId}`}>Back to student details</Link>}
        </div>
      </div>

      <section className="data-card audit-card">
        <div className="audit-card-heading">
          <div className="audit-heading-icon"><FileClock size={20} aria-hidden="true" /></div>
          <div>
            <h2>Activity records</h2>
            <p>Records are shown newest first. Date filters include the full selected days.</p>
          </div>
          <div className="audit-header-controls">
            <label className="audit-view-select" htmlFor="audit-history-view">
              <span>History view</span>
              <PortalSelect label="History view" id="audit-history-view" value={historyType} onChange={event => {
                setHistoryType(event.target.value);
                setFilters(EMPTY_FILTERS);
                setAppliedFilters(EMPTY_FILTERS);
                setPage(1);
                setLoading(true);
              }}>
                <option value="processing">Processing and reopening</option>
                <option value="">All recorded activity</option>
              </PortalSelect>
            </label>
            <ExportAuditCsvButton filters={{ ...appliedFilters, search: appliedSearch, studentId, historyType }} />
          </div>
        </div>
        <div className="audit-controls">
          <section className="audit-search-section" aria-labelledby="audit-search-heading">
            <div className="audit-section-heading">
              <h3 id="audit-search-heading">Search records</h3>
              <p>Find activity by student ID, staff member name, or GUC email.</p>
            </div>
            <AuditHistorySearchBar value={search} onChange={setSearch} onSearch={applySearch} />
          </section>
          <FilterDisclosure label="Advanced filters" count={Object.values(appliedFilters).filter(Boolean).length}><section className="audit-filter-section" aria-labelledby="audit-filter-heading">
            <div className="audit-section-heading">
              <h3 id="audit-filter-heading">Filter records</h3>
              <p>Combine an action type with an inclusive date range.</p>
            </div>
            <AuditHistoryFilters
              filters={filters}
              actions={data?.actions || []}
              onChange={updateFilter}
              onApply={applyFilters}
              onClear={clearFilters}
            />
          </section></FilterDisclosure>
        </div>
        {error ? (
          <div className="resource-state audit-error" role="alert">
            <p>{error}</p>
            <button type="button" className="secondary" onClick={retry}>Retry</button>
          </div>
        ) : loading ? (
          <div className="resource-state" role="status">Loading schedule audit history…</div>
        ) : !data?.items.length ? (
          <div className="resource-state audit-empty">
            <Clock3 size={28} aria-hidden="true" />
            <h3>No matching activity</h3>
            <p>Try a different action or date range, or clear the filters.</p>
          </div>
        ) : (
          <>
            <div className="audit-result-count" role="status">
              Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, data.total)} of {data.total} records
            </div>
            <div className="table-scroll audit-table-scroll">
              <table className="audit-history-table"><caption className="sr-only">Schedule activity with full details available per record</caption>
                <thead><tr><th>Action</th><th>Student / entity</th><th>Performed by</th><th>Date & time · Cairo</th><th>Action</th></tr></thead>
                <tbody>{data.items.map(item=><tr key={item.id}>
                  <td><StatusBadge>{item.action}</StatusBadge></td>
                  <td><strong>{item.relatedEntity?.name || item.relatedEntity?.type || '—'}</strong><small>{item.relatedEntity?.identifier}</small></td>
                  <td><strong>{item.user?.name || 'Unknown user'}</strong><small>{item.user?.role || '—'}</small></td>
                  <td>{formatDateTime(item.actionDate)}</td>
                  <td><button type="button" className="text-button portal-row-action" aria-label={`Details for ${item.action} on ${formatDateTime(item.actionDate)}`} onClick={()=>setSelectedRecord(item)}>Details</button></td>
                </tr>)}</tbody>
              </table>
            </div>
            <footer className="pagination audit-pagination">
              <span>{data.total} records · Page {page} of {totalPages}</span>
              <div>
                <button type="button" className="secondary" disabled={page <= 1} onClick={() => changePage(page - 1)}>Previous</button>
                <button type="button" className="secondary" disabled={page >= totalPages} onClick={() => changePage(page + 1)}>Next</button>
              </div>
            </footer>
          </>
        )}
      </section>
      {selectedRecord && <RecordInspector title={selectedRecord.action} subtitle={formatDateTime(selectedRecord.actionDate)} onClose={()=>setSelectedRecord(null)}><dl className="portal-summary-list">{Object.entries({
        'Schedule version':selectedRecord.scheduleVersion ?? '—', 'Reopening reason':selectedRecord.reopeningReason || '—', Description:selectedRecord.description || '—',
        User:selectedRecord.user?.name || 'Unknown user', Email:selectedRecord.user?.email || '—', Role:selectedRecord.user?.role || '—',
        Entity:selectedRecord.relatedEntity?.name || selectedRecord.relatedEntity?.type || '—', Identifier:selectedRecord.relatedEntity?.identifier || '—', 'Date & time · Cairo':formatDateTime(selectedRecord.actionDate)
      }).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></RecordInspector>}
    </div>
  );
}
