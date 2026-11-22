import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getAdvisorStudents } from '../../api/advisorStudentDirectoryApi';
import AdvisingStudentTable from '../../components/advisor/AdvisingStudentTable';
import { useAuth } from '../../context/authSession';
import FilterToolbar from '../../components/layout/FilterToolbar';
import ToolbarSearch from '../../components/layout/ToolbarSearch';
import PortalState from '../../components/layout/PortalState';
import StudentFilters from '../../components/common/StudentFilters';
import PageNumbers from '../../components/common/PageNumbers';

const emptyFilters = { advisorId: [], major: [], pendingRequestType: [], workflowStatus: [], advisingReason: [] };

export default function AdvisingStudentListPage() {
  const { user } = useAuth();
  const base = user.role === 'Coordinator' ? '/coordinator' : '/advisor';
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [query, setQuery] = useSearchParams();
  const search = useMemo(() => ({ text: query.get('search') || '' }), [query]);
  const [searchText, setSearchText] = useState(search.text);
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
    // URL navigation can restore a different search than the current draft.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSearchText(search.text);
  }, [search.text]);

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
          <div className="advisor-students-toolbar">
            <FilterToolbar filterCount={activeFilterCount} onOpen={() => setFilterDraft({ ...filters })}
              search={<ToolbarSearch value={searchText} onChange={setSearchText} onSearch={text => changeSearch({ text })} loading={loading}
                label="Search advising students" placeholder="Search by name, ID or email" />}>
              <div className="toolbar-filter-panel">
                <form className="toolbar-filter-form" onSubmit={event => { event.preventDefault(); changeFilters(filterDraft || filters); }}>
                  <StudentFilters filters={filterDraft || filters} setFilters={setFilterDraft} showSemesterFilter={false} showPendingRequestFilter showMyStudents={user.role === 'Advisor'} />
                  <div className="toolbar-filter-actions">
                    <button type="submit" className="primary">Apply filters</button>
                    <button type="button" className="secondary" onClick={() => { setFilterDraft({ ...emptyFilters }); changeFilters(emptyFilters); }}>Clear filters</button>
                  </div>
                </form>
              </div>
            </FilterToolbar>
          </div>
          {(filters.workflowStatus.length > 0 || filters.advisingReason.length > 0) && <div className="advising-active-filters" aria-label="Additional active filters">
            {filters.workflowStatus.length > 0 && <span>Workflow: {filters.workflowStatus.join(', ')}</span>}
            {filters.advisingReason.length > 0 && <span>Advising reason: {filters.advisingReason.join(', ')}</span>}
            <button type="button" className="text-button" onClick={() => changeFilters(previous => ({ ...previous, workflowStatus: [], advisingReason: [] }))}>Clear additional filters</button>
          </div>}
          {loading && <PortalState tone="loading" title="Loading advising students" />}
          {error && <PortalState tone="error" title="Roster could not be loaded" description={error} actionLabel="Try again" onAction={() => { setLoading(true); setError(null); setReloadKey(k => k + 1); }} />}
          {!loading && !error && (students.length ? <AdvisingStudentTable students={students} basePath={base} /> : <PortalState tone="filtered" title="No students match" description="Try another name or adjust the roster filters." />)}

          <PageNumbers page={pagination.page} total={total} limit={pagination.limit} noun="students" disabled={loading || !!error} onPage={changePage} />
        </div>


      </div>
    </div>
  );
}
