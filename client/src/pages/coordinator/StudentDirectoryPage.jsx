import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SlidersHorizontal } from 'lucide-react';
import client from '../../api/axiosClient';
import { useResource } from '../../components/admin/adminHooks';
import { Pagination } from '../../components/admin/ResourceState';
import Modal from '../../components/admin/Modal';
import StudentSearchBar from '../../components/common/StudentSearchBar';
import StudentFilterPanel from '../../components/coordinator/StudentFilterPanel';
import StudentDirectoryTable from '../../components/coordinator/StudentDirectoryTable';
import { listAdvisors } from '../../api/advisorManagementApi';
import { useAuth } from '../../context/authSession';

const emptyFilters = { studentType: [], major: [], semester: [], advisor: [], standing: [], status: [], blockingStep: [], accountStatus: [] };
const moreLabels = { advisor: 'Advisor', standing: 'Standing', status: 'Workflow', blockingStep: 'Blocking status', accountStatus: 'Account status' };
const loadStudents = (params, signal) => client.get('/student-details', { params, signal, paramsSerializer: { indexes: null } }).then(response => response.data);
const loadAdvisors = () => listAdvisors().then(items => items.filter(advisor => advisor.role === 'Advisor'));

export default function StudentDirectoryPage({ basePath = '/coordinator/students' }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [draft, setDraft] = useState(null);
  const query = useMemo(() => {
    const page = Number(params.get('page'));
    return { ...Object.fromEntries(Object.keys(emptyFilters).map(key => [key, params.getAll(key).filter(Boolean)])), search: params.get('search') || '', page: Number.isSafeInteger(page) && page > 0 ? page : 1 };
  }, [params]);
  const resource = useResource(loadStudents, query);
  const advisorResource = useResource(loadAdvisors, {});
  const activeCount = Object.keys(emptyFilters).filter(key => query[key].length).length;
  const moreCount = Object.keys(moreLabels).filter(key => query[key].length).length;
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
    </div></div>
    <div className="staff-directory-layout"><div>
      <div className="advising-search-toolbar">
        <StudentSearchBar combined placeholder="Search by Sudent id,name,email" value={query.search} onChange={({ text }) => updateQuery({ search: text, page: 1 })} />
        <StudentFilterPanel mode="quick" filters={query} setFilters={(key, value) => updateQuery({ [key]: value, page: 1 })} />
        <div className="advising-all-filters-control"><span>FILTERS</span>
          <button type="button" aria-haspopup="dialog" onClick={() => setDraft({ ...query })}><SlidersHorizontal size={15} aria-hidden="true" /> All filters{activeCount > 0 && <span className="portal-filter-count">{activeCount}</span>}</button>
        </div>
      </div>
      {moreCount > 0 && <div className="advising-active-filters" aria-label="Additional active filters">
        {Object.entries(moreLabels).filter(([key]) => query[key].length).map(([key, label]) => <span key={key}>{label}: {query[key].map(value => key === 'advisor' ? value === 'unassigned' ? 'Unassigned' : advisorResource.data?.find(advisor => String(advisor.id || advisor._id) === value)?.fullName || 'Selected advisor' : value).join(', ')}</span>)}
        <button type="button" className="text-button" onClick={() => updateQuery({ ...Object.fromEntries(Object.keys(moreLabels).map(key => [key, []])), page: 1 })}>Clear additional filters</button>
      </div>}
      {draft && <Modal title="All filters" subtitle="5 additional filters" onClose={() => setDraft(null)}>
        <div className="advising-all-filters-panel">
          {advisorResource.error && <p className="form-error" role="alert">Unable to load advisor names. <button type="button" className="text-button" onClick={advisorResource.reload}>Retry</button></p>}
          <StudentFilterPanel mode="remaining" filters={draft} advisors={advisorResource.data || []} setFilters={(key, value) => setDraft(previous => ({ ...previous, [key]: value }))} />
          <div className="advising-all-filters-footer">
            <button type="button" className="text-button" onClick={() => setDraft(previous => ({ ...previous, ...emptyFilters }))}>Clear all</button>
            <button type="button" className="primary" onClick={() => { updateQuery({ ...draft, page: 1 }); setDraft(null); }}>Show students</button>
          </div>
        </div>
      </Modal>}
      <section id="student-directory-results" className="data-card">
        <StudentDirectoryTable students={resource.data?.items || []} loading={resource.loading} error={resource.error} onRetry={resource.reload} basePath={basePath} showAcademicHistory={user?.role === 'Coordinator'} />
        {!resource.loading && !resource.error && resource.data && <Pagination data={resource.data} page={query.page} onPage={page => updateQuery({ page })} />}
      </section>
    </div></div>
  </div>;
}
