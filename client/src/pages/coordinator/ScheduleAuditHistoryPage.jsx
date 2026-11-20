import ClickableRow from '../../components/layout/ClickableRow';
import StatusBadge from '../../components/layout/StatusBadge';
import Modal from '../../components/admin/Modal';
import SearchAndFilterBar from '../../components/layout/SearchAndFilterBar';
import RefreshButton from '../../components/layout/RefreshButton';
import ToolbarSearch from '../../components/layout/ToolbarSearch';
import PageNumbers from '../../components/common/PageNumbers';
import { formatDateTime } from '../../utils/presentation';
import PortalSelect from '../../components/common/PortalSelect';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Clock3, FileClock } from 'lucide-react';
import { getScheduleAudit } from '../../api/scheduleAuditApi';
import AuditHistoryFilters from '../../components/coordinator/AuditHistoryFilters';
import ExportAuditCsvButton from '../../components/coordinator/ExportAuditCsvButton';
import { useAuth } from '../../context/authSession';
import './scheduleAuditHistory.css';

const PAGE_SIZE = 20;
const EMPTY_FILTERS = { action: [], startDate: '', endDate: '' };


export default function ScheduleAuditHistoryPage({ studentId: selectedStudentId } = {}) {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const studentId = selectedStudentId || params.get('studentId') || '';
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


  return (
    <div className="schedule-audit-page schedule-audit-history">
      <div className="page-heading">
        <div>
          <p className="eyebrow">{user?.role === 'Administrator' ? 'ADMINISTRATION' : 'COORDINATION MANAGEMENT'}</p>
          <h1>{studentId ? 'Student processing history' : 'Schedule audit history'}</h1>
          <p>Review recorded schedule activity, who performed it, and when it happened.</p>
          {studentId && <Link to={`/${user?.role === 'Administrator' ? 'admin' : 'coordinator'}/students/${studentId}`}>Back to student details</Link>}
        </div>
        <RefreshButton disabled={loading} onClick={retry} />
      </div>

      <SearchAndFilterBar filters={[{ key: 'action', label: 'Action', value: appliedFilters.action, options: (data?.actions || []).map(value => ({ value, label: value })) }]} onFilterChange={(key, value) => { const next = { ...appliedFilters, [key]: value }; setFilters(next); setAppliedFilters(next); setPage(1); setLoading(true); }} filterCount={Object.values(appliedFilters).filter(value => value.length > 0).length}
        search={<ToolbarSearch value={search} onChange={setSearch} onSearch={applySearch} active={Boolean(appliedSearch)}
          label="Search audit history" placeholder="Student ID, staff name, or GUC email" />}>
        <div className="toolbar-filter-panel">
          <AuditHistoryFilters filters={filters} actions={data?.actions || []} onChange={updateFilter} onApply={applyFilters} onClear={clearFilters} />
        </div>
      </SearchAndFilterBar>

      <section className="data-card audit-card">
        <div className="audit-card-heading">
          <div className="audit-heading-icon"><FileClock size={20} aria-hidden="true" /></div>
          <div>
            <h2>Activity records</h2>
            <p>Records are shown newest first. Date filters include the full selected days in Cairo time.</p>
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
                <tbody>{data.items.map(item=><ClickableRow key={item.id} onOpen={() => setSelectedRecord(item)} label={`Open ${item.action} activity`}>
                  <td><StatusBadge>{item.action}</StatusBadge></td>
                  <td><strong>{item.relatedEntity?.name || item.relatedEntity?.type || '—'}</strong><small>{item.relatedEntity?.identifier}</small></td>
                  <td><strong>{item.user?.name || 'Unknown user'}</strong><small>{item.user?.role || '—'}</small></td>
                  <td>{formatDateTime(item.actionDate)}</td>
                  <td><span className="row-chevron" aria-hidden="true">&rsaquo;</span></td>
                </ClickableRow>)}</tbody>
              </table>
            </div>
            <PageNumbers page={page} total={data.total} limit={PAGE_SIZE} noun="records" onPage={changePage} />
          </>
        )}
      </section>
      {selectedRecord && <Modal title="Activity record" onClose={()=>setSelectedRecord(null)} showClose={false}>
        <div className="removal-dialog audit-dialog">
          <div className="removal-dialog-summary">
            <div>
              <h3>{selectedRecord.relatedEntity?.name || selectedRecord.relatedEntity?.type || 'Unknown record'}</h3>
              <p>{selectedRecord.relatedEntity?.identifier || 'No identifier'}</p>
            </div>
            <StatusBadge>{selectedRecord.action}</StatusBadge>
          </div>
          <dl className="removal-dialog-facts">
            <div><dt>Performed by</dt><dd>{selectedRecord.user?.name || 'Unknown user'}<span>{selectedRecord.user?.role || '—'}</span></dd></div>
            <div><dt>Email</dt><dd>{selectedRecord.user?.email || '—'}</dd></div>
            <div><dt>Date & time · Cairo</dt><dd>{formatDateTime(selectedRecord.actionDate)}</dd></div>
            <div><dt>Schedule version</dt><dd>{selectedRecord.scheduleVersion ?? '—'}</dd></div>
          </dl>
          <section className="removal-dialog-block" aria-label="Description"><h3>Description</h3><p className="removal-dialog-text">{selectedRecord.description || '—'}</p></section>
          {selectedRecord.reopeningReason && <section className="removal-dialog-block" aria-label="Reopening reason"><h3>Reopening reason</h3><p className="removal-dialog-text">{selectedRecord.reopeningReason}</p></section>}
        </div>
        <div className="modal-actions"><button type="button" className="secondary" onClick={()=>setSelectedRecord(null)}>Close</button></div>
      </Modal>}
    </div>
  );
}
