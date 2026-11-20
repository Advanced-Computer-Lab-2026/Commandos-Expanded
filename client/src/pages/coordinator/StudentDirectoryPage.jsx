import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import client from '../../api/axiosClient';
import { useResource } from '../../components/admin/adminHooks';
import { Pagination } from '../../components/admin/ResourceState';
import SearchAndFilterBar from '../../components/layout/SearchAndFilterBar';
import RefreshButton from '../../components/layout/RefreshButton';
import ToolbarSearch from '../../components/layout/ToolbarSearch';
import StudentFilterPanel from '../../components/coordinator/StudentFilterPanel';
import StudentDirectoryTable from '../../components/coordinator/StudentDirectoryTable';
import { listAdvisors } from '../../api/advisorManagementApi';
import { useAuth } from '../../context/authSession';

const emptyFilters = { studentType: [], major: [], semester: [], advisor: [], standing: [], status: [], blockingStep: [], accountStatus: [] };
const loadStudents = (params, signal) => client.get('/student-details', { params, signal, paramsSerializer: { indexes: null } }).then(response => response.data);
const loadAdvisors = () => listAdvisors().then(items => items.filter(advisor => advisor.role === 'Advisor'));

export default function StudentDirectoryPage({ basePath = '/coordinator/students' }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [searchText, setSearchText] = useState(() => new URLSearchParams(window.location.search).get('search') || '');
  const [filterDraft, setFilterDraft] = useState(null);
  const query = useMemo(() => {
    const page = Number(params.get('page'));
    return { ...Object.fromEntries(Object.keys(emptyFilters).map(key => [key, params.getAll(key).filter(Boolean)])), search: params.get('search') || '', page: Number.isSafeInteger(page) && page > 0 ? page : 1 };
  }, [params]);
  const resource = useResource(loadStudents, query);
  const advisorResource = useResource(loadAdvisors, {});
  const activeCount = Object.keys(emptyFilters).filter(key => query[key].length).length;
  const draftFilters = filterDraft || query;
  const clearAll = () => { setSearchText(''); setFilterDraft(null); updateQuery({ ...emptyFilters, search: '', page: 1 }); };
  function updateQuery(values) {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      for (const [key, value] of Object.entries(values)) {
        next.delete(key);
        if (Array.isArray(value)) value.forEach(item => next.append(key, item));
        else if (value && !(key === 'page' && value === 1)) next.set(key, String(value));
      }
      return next;
    }, { replace: true });
  }
  return <div className="student-directory">
    <div className="page-heading"><div>
      <p className="eyebrow">{user?.role === 'Administrator' ? 'ADMINISTRATION' : 'COORDINATION MANAGEMENT'}</p>
      <h1>Students</h1><p>Select a student to view details and manage their advisor.</p>
    </div><RefreshButton label="Refresh" disabled={resource.loading} onClick={() => { resource.reload(); advisorResource.reload(); }} /></div>
    <div className="staff-directory-layout"><div>
      <SearchAndFilterBar filterCount={activeCount}
        quickContent={<StudentFilterPanel mode="quick" filters={query} setFilters={(key, value) => { setFilterDraft(null); updateQuery({ [key]: value, page: 1 }); }} />}
        search={<ToolbarSearch value={searchText} onChange={setSearchText} onSearch={text => updateQuery({ search: text, page: 1 })} active={Boolean(query.search)}
          label="Search students" placeholder="Search by student ID, name or email" />}>
        <div className="toolbar-filter-panel">
          {advisorResource.error && <p className="form-error" role="alert">Unable to load advisor names. <button type="button" className="text-button" onClick={advisorResource.reload}>Retry</button></p>}
          <form className="toolbar-filter-form" onSubmit={event => { event.preventDefault(); updateQuery({ ...Object.fromEntries(Object.keys(emptyFilters).map(key => [key, draftFilters[key]])), page: 1 }); setFilterDraft(null); }}>
            <StudentFilterPanel mode="remaining" filters={draftFilters} advisors={advisorResource.data || []} setFilters={(key, value) => setFilterDraft(previous => ({ ...(previous || query), [key]: value }))} />
            <div className="toolbar-filter-actions">
              <button type="submit" className="primary">Apply filters</button>
              <button type="button" className="secondary" onClick={clearAll}>Clear filters</button>
            </div>
          </form>
        </div>
      </SearchAndFilterBar>
      <section id="student-directory-results" className="data-card">
        <StudentDirectoryTable students={resource.data?.items || []} loading={resource.loading} error={resource.error} onRetry={resource.reload} basePath={basePath} showAcademicHistory={user?.role === 'Coordinator'} />
        {!resource.loading && !resource.error && resource.data && <Pagination noun="students" data={resource.data} page={query.page} onPage={page => updateQuery({ page })} />}
      </section>
    </div></div>
  </div>;
}
