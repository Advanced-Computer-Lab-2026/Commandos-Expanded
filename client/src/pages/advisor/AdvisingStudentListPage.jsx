import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getAdvisorStudents } from '../../api/advisorStudentDirectoryApi';
import AdvisingStudentTable from '../../components/advisor/AdvisingStudentTable';
import ToolbarSearch from '../../components/layout/ToolbarSearch';
import FilterToolbar from '../../components/layout/FilterToolbar';
import { useAuth } from '../../context/authSession';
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
  const filters = useMemo(() => Object.fromEntries(Object.keys(emptyFilters).map(key => [key, query.getAll(key).filter(value => value && value !== 'all')])), [query]);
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
    updateQuery({ search: value, page: 1 });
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
    <div className="advisor-student-directory student-directory coordinator-student-directory">
      <div className="page-heading">
        <div>
          <p className="eyebrow">{user.role === 'Coordinator' ? 'COORDINATOR WORKSPACE' : 'ADVISOR WORKSPACE'}</p>
          <h1>Advising students</h1>
          <p>View all advising students, including students assigned to other advisors.</p>
        </div>
      </div>

      <div className="advisor-roster-layout">
        <div>
          <FilterToolbar filterCount={filters.advisingReason.length ? 1 : 0}
            search={<ToolbarSearch hideActions value={search.text} onChange={changeSearch} onSearch={changeSearch} label="Search advising students" placeholder="Search by student ID, name or email" />}
            inlineFilters={<StudentFilters filters={filters} setFilters={changeFilters} showSemesterFilter={false} showPendingRequestFilter showAdvisingReasonFilter={false} showMyStudents={user.role === 'Advisor'} />}>
            <div className="toolbar-filter-panel"><StudentFilters filters={filters} setFilters={changeFilters} showAdvisorFilter={false} showBaseFilters={false} showWorkflowFilter={false} showSemesterFilter={false} showMyStudents={false} /></div>
          </FilterToolbar>
          {loading && <PortalState tone="loading" title="Loading advising students" />}
          {error && <PortalState tone="error" title="Roster could not be loaded" description={error} actionLabel="Try again" onAction={() => { setLoading(true); setError(null); setReloadKey(k => k + 1); }} />}
          {!loading && !error && (students.length ? <AdvisingStudentTable students={students} basePath={base} /> : <PortalState tone="filtered" title="No students match" description="Try another name or adjust the roster filters." />)}

          <PageNumbers page={pagination.page} total={total} limit={pagination.limit} noun="students" disabled={loading || !!error} onPage={changePage} />
        </div>


      </div>
    </div>
  );
}
