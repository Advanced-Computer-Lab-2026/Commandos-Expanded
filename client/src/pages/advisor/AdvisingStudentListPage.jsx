import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getAdvisorStudents } from '../../api/advisorStudentDirectoryApi';
import AdvisingStudentTable from '../../components/advisor/AdvisingStudentTable';
import StudentSearchBar from '../../components/common/StudentSearchBar';
import { useAuth } from '../../context/authSession';
import Modal from '../../components/admin/Modal';
import { SlidersHorizontal } from 'lucide-react';
import PortalState from '../../components/layout/PortalState';
import StudentFilters from '../../components/common/StudentFilters';

const emptyFilters = { advisorId: [], major: [], pendingRequestType: [], workflowStatus: [], advisingReason: [] };

export default function AdvisingStudentListPage() {
  const { user } = useAuth();
  const base = user.role === 'Coordinator' ? '/coordinator' : '/advisor';
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [query, setQuery] = useSearchParams();
  const search = useMemo(() => ({ text: query.get('search') || '' }), [query]);
  const [filterDraft, setFilterDraft] = useState(null);
  const filters = useMemo(() => Object.fromEntries(Object.keys(emptyFilters).map(key => [key, query.getAll(key).filter(value => value && value !== 'all')])), [query]);
  const activeFilterCount = Object.values(filters).filter(values => values.length > 0).length;
  const pagination = useMemo(() => {
    const page = Number(query.get('page'));
    return { page: Number.isSafeInteger(page) && page > 0 ? page : 1, limit: 10 };
  }, [query]);

  const [total, setTotal] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    // URL navigation can restore a different search without a control change.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true); setError(null);
    async function fetchStudents() {
      try {
        const params = {
          search: search.text,
          searchBy: search.searchBy,
          ...filters,
          page: pagination.page,
          limit: pagination.limit,
        };
        const response = await getAdvisorStudents(params);
        if (cancelled) return;
        setStudents(response.data.items);
        setTotal(response.data.total);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError('Failed to load student roster. Please try again.');
        console.error(err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchStudents();
    return () => { cancelled = true; };
  }, [search, filters, pagination, reloadKey]);

  function changeSearch(value) {
    updateQuery({ search: value.text, page: 1 });
  }
  function changeFilters(value) {
    updateQuery({ ...(typeof value === 'function' ? value(filters) : value), page: 1 });
  }
  function changePage(page) {
    updateQuery({ page });
  }
  function updateQuery(values) {
    setQuery(previous => {
      const next = new URLSearchParams(previous);
      for (const [key, value] of Object.entries(values)) {
        if (Array.isArray(value)) {
          next.delete(key);
          value.forEach(item => next.append(key, item));
        } else if (!value || (key === 'page' && value === 1)) next.delete(key);
        else next.set(key, String(value));
      }
      return next;
    }, { replace: true });
  }


  return (
    <div className="advisor-student-directory">
      <div className="page-heading">
        <div>
          <p className="eyebrow">{user.role === 'Coordinator' ? 'COORDINATOR WORKSPACE' : 'ADVISOR WORKSPACE'}</p>
          <h1>Advising students</h1>
          <p>View all advising students, including students assigned to other advisors.</p>
        </div>
      </div>

      <div className="advisor-roster-layout">
        <div>
          <div className="advising-search-toolbar">
            <StudentSearchBar combined value={search.text} onChange={changeSearch} />
            <StudentFilters filters={filters} setFilters={changeFilters} showSemesterFilter={false} showPendingRequestFilter showAdditionalFilters={false} showMyStudents={user.role === 'Advisor'} />
            <div className="advising-all-filters-control">
              <span>FILTERS</span>
              <button type="button" aria-haspopup="dialog" onClick={() => setFilterDraft({ ...filters })}>
                <SlidersHorizontal size={15} aria-hidden="true" /> All filters
                {activeFilterCount > 0 && <span className="portal-filter-count">{activeFilterCount}</span>}
              </button>
            </div>
          </div>
          {filterDraft && <Modal title="All filters" subtitle="5 filters" onClose={() => setFilterDraft(null)}>
            <div className="advising-all-filters-panel">
              <StudentFilters filters={filterDraft} setFilters={setFilterDraft} showSemesterFilter={false} showPendingRequestFilter showMyStudents={user.role === 'Advisor'} />
              <div className="advising-all-filters-footer">
                <button type="button" className="text-button" onClick={() => setFilterDraft({ ...emptyFilters })}>Clear all</button>
                <button type="button" className="primary" onClick={() => { changeFilters(filterDraft); setFilterDraft(null); }}>Show students</button>
              </div>
            </div>
          </Modal>}
          {(filters.workflowStatus.length > 0 || filters.advisingReason.length > 0) && <div className="advising-active-filters" aria-label="Additional active filters">
            {filters.workflowStatus.length > 0 && <span>Workflow: {filters.workflowStatus.join(', ')}</span>}
            {filters.advisingReason.length > 0 && <span>Advising reason: {filters.advisingReason.join(', ')}</span>}
            <button type="button" className="text-button" onClick={() => changeFilters(previous => ({ ...previous, workflowStatus: [], advisingReason: [] }))}>Clear additional filters</button>
          </div>}
          {loading && <PortalState tone="loading" title="Loading advising students" />}
          {error && <PortalState tone="error" title="Roster could not be loaded" description={error} actionLabel="Try again" onAction={() => { setLoading(true); setError(null); setReloadKey(k => k + 1); }} />}
          {!loading && !error && (students.length ? <AdvisingStudentTable students={students} basePath={base} /> : <PortalState tone="filtered" title="No students match" description="Try another name or adjust the roster filters." />)}

          <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', marginTop: '24px' }}>
            <button
              disabled={loading || !!error || pagination.page === 1}
              onClick={() => changePage(pagination.page - 1)}
              className="secondary"
            >
              Previous
            </button>
            <span style={{ alignSelf: 'center' }}>Page {pagination.page}</span>
            <button
              disabled={loading || !!error || pagination.page * pagination.limit >= total}
              onClick={() => changePage(pagination.page + 1)}
              className="secondary"
            >
              Next
            </button>
          </div>
        </div>


      </div>
    </div>
  );
}
