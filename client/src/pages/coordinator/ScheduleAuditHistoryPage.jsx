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

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

export default function ScheduleAuditHistoryPage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const studentId = params.get('studentId') || '';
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
          <h1>{studentId ? 'Student processing history' : 'Schedule Audit History'}</h1>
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
              <select id="audit-history-view" value={historyType} onChange={event => {
                setHistoryType(event.target.value);
                setFilters(EMPTY_FILTERS);
                setAppliedFilters(EMPTY_FILTERS);
                setPage(1);
                setLoading(true);
              }}>
                <option value="processing">Processing and reopening</option>
                <option value="">All recorded activity</option>
              </select>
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
          <section className="audit-filter-section" aria-labelledby="audit-filter-heading">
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
          </section>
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
              <table className="audit-history-table">
                <thead>
                  <tr>
                    <th scope="col">Action</th>
                    <th scope="col">Schedule version</th>
                    <th scope="col">Reopening reason</th>
                    <th scope="col">Description</th>
                    <th scope="col">User</th>
                    <th scope="col">Role</th>
                    <th scope="col">Related entity</th>
                    <th scope="col">Date &amp; time</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map(item => (
                    <tr key={item.id}>
                      <td><span className="audit-action-badge">{item.action}</span></td>
                      <td>{item.scheduleVersion ?? '—'}</td>
                      <td>{item.reopeningReason || '—'}</td>
                      <td className="audit-description">{item.description}</td>
                      <td>
                        <strong>{item.user?.name || 'Unknown user'}</strong>
                        {item.user?.email && <span className="audit-cell-subtitle">{item.user.email}</span>}
                      </td>
                      <td>{item.user?.role || '—'}</td>
                      <td>
                        <strong>{item.relatedEntity?.name || item.relatedEntity?.type || '—'}</strong>
                        {item.relatedEntity?.identifier && <span className="audit-cell-subtitle">{item.relatedEntity.identifier}</span>}
                      </td>
                      <td>{formatDate(item.actionDate)}</td>
                    </tr>
                  ))}
                </tbody>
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
    </div>
  );
}
