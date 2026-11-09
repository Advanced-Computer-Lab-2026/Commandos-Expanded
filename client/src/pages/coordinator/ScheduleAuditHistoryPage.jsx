import { useEffect, useState } from 'react';
import { Clock3, FileClock } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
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
  const [searchParams] = useSearchParams();
  const studentRecordId = searchParams.get('student') || '';
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [historyView, setHistoryView] = useState('all');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [data, setData] = useState(null);
  const [completedRequestKey, setCompletedRequestKey] = useState('');
  const [requestError, setRequestError] = useState({ key: '', message: '' });
  const requestKey = JSON.stringify({
    filters: appliedFilters,
    search: appliedSearch,
    historyView,
    student: studentRecordId,
    page,
    reloadKey,
  });
  const loading = completedRequestKey !== requestKey;
  const error = requestError.key === requestKey ? requestError.message : '';

  useEffect(() => {
    const controller = new AbortController();
    getScheduleAudit({
      ...appliedFilters,
      historyView,
      ...(studentRecordId ? { student: studentRecordId } : {}),
      search: appliedSearch,
      page,
      limit: PAGE_SIZE,
    }, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setData(result);
        setRequestError({ key: requestKey, message: '' });
        setCompletedRequestKey(requestKey);
      })
      .catch(requestError => {
        if (requestError.name !== 'CanceledError' && requestError.code !== 'ERR_CANCELED') {
          setRequestError({
            key: requestKey,
            message: requestError.response?.data?.message || 'Unable to load schedule audit history.',
          });
          setCompletedRequestKey(requestKey);
        }
      })
    return () => controller.abort();
  }, [appliedFilters, appliedSearch, historyView, page, reloadKey, requestKey, studentRecordId]);

  function updateFilter(key, value) {
    setFilters(current => ({ ...current, [key]: value }));
  }

  function applyFilters() {
    setPage(1);
    setAppliedFilters({ ...filters });
    setReloadKey(current => current + 1);
  }

  function applySearch(value) {
    setPage(1);
    if (value === appliedSearch && page === 1) setReloadKey(current => current + 1);
    setAppliedSearch(value);
  }

  function clearFilters() {
    setFilters({ ...EMPTY_FILTERS });
    setAppliedFilters({ ...EMPTY_FILTERS });
    setPage(1);
    setReloadKey(current => current + 1);
  }

  function changePage(nextPage) {
    setPage(nextPage);
  }

  function changeHistoryView(value) {
    setPage(1);
    setHistoryView(value);
  }

  function retry() {
    setReloadKey(value => value + 1);
  }

  const totalPages = Math.max(1, Math.ceil((data?.total || 0) / PAGE_SIZE));
  const auditPath = user?.role === 'Administrator' ? '/admin/schedule-audit' : '/coordinator/schedule-audit';
  const exportFilters = {
    ...appliedFilters,
    historyView,
    ...(studentRecordId ? { student: studentRecordId } : {}),
    search: appliedSearch,
  };

  return (
    <div className="schedule-audit-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">{user?.role === 'Administrator' ? 'ADMINISTRATION' : 'COORDINATION MANAGEMENT'}</p>
          <h1>{studentRecordId && data?.student ? `Schedule History · ${data.student.fullName}` : 'Schedule Audit History'}</h1>
          <p>{studentRecordId && data?.student
            ? `Student ID ${data.student.studentId || 'not recorded'} · ${data.student.email || 'No email recorded'}`
            : 'Review recorded schedule activity for all advising students, who performed it, and when it happened.'}</p>
          {studentRecordId && (
            <Link className="audit-global-history-link" to={auditPath}>View global schedule history</Link>
          )}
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
            <label className="audit-view-select">
              <span>History View</span>
              <select value={historyView} onChange={event => changeHistoryView(event.target.value)}>
                <option value="all">All schedule activity</option>
                <option value="processing">Schedule processing</option>
                <option value="reopening">Schedule reopening</option>
              </select>
            </label>
            <ExportAuditCsvButton filters={exportFilters} />
          </div>
        </div>
        <div className="audit-controls">
          <section className="audit-search-section" aria-labelledby="audit-search-heading">
            <div className="audit-section-heading">
              <h3 id="audit-search-heading">Search records</h3>
              <p>Find activity by student ID, staff name, or GUC email.</p>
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
                    <th scope="col">Student ID</th>
                    <th scope="col">Action</th>
                    <th scope="col">Schedule version</th>
                    <th scope="col">Staff member</th>
                    <th scope="col">GUC email</th>
                    <th scope="col">Role</th>
                    <th scope="col">Date &amp; time</th>
                    <th scope="col">Reopening reason</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map(item => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.relatedEntity?.identifier || '—'}</strong>
                        {item.relatedEntity?.name && <span className="audit-cell-subtitle">{item.relatedEntity.name}</span>}
                      </td>
                      <td>
                        <span className="audit-action-badge">{item.action}</span>
                        {item.description && <span className="audit-cell-subtitle">{item.description}</span>}
                      </td>
                      <td>{item.scheduleVersion ?? '—'}</td>
                      <td>
                        <strong>{item.user?.name || 'Unknown user'}</strong>
                      </td>
                      <td>{item.user?.email || '—'}</td>
                      <td>{item.user?.role || '—'}</td>
                      <td>{formatDate(item.actionDate)}</td>
                      <td>{item.reopeningReason || '—'}</td>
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
