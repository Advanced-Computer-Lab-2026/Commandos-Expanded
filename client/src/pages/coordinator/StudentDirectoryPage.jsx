import { useState } from 'react';
import { Users, Search } from 'lucide-react';
import { listStudents, listAdvisors } from '../../api/studentDirectoryApi';
import StudentSearchBar from '../../components/coordinator/StudentSearchBar';
import StudentFilterPanel from '../../components/coordinator/StudentFilterPanel';
import StudentDirectoryTable from '../../components/coordinator/StudentDirectoryTable';
import ResourceState, { Pagination } from '../../components/admin/ResourceState';
import { useResource } from '../../components/admin/adminHooks';
import { useNavigate } from 'react-router-dom';

export default function CoordinatorDashboard() {
  const navigate = useNavigate();
  const [query, setQuery] = useState({
    page: 1,
    search: '',
    studentType: '',
    major: '',
    semester: '',
    standing: '',
    accountStatus: '',
    status: '',
    blockingStep: '',
    advisor: ''
  });

  const [advisors, setAdvisors] = useState([]);

  // Fetch the students list using the unified admin resource hook
  const resource = useResource(listStudents, query);

  // Load advisors for the filter dropdown on mount
  useState(() => {
    listAdvisors().then(data => setAdvisors(data)).catch(console.error);
  }, []);

  function updateFilter(key, value) {
    setQuery(q => ({ ...q, [key]: value, page: 1 }));
  }

  function clearFilters() {
    setQuery(q => ({
      ...q,
      search: '',
      studentType: '',
      major: '',
      semester: '',
      standing: '',
      accountStatus: '',
      status: '',
      blockingStep: '',
      advisor: '',
      page: 1
    }));
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">COORDINATOR MANAGEMENT</p>
          <h1>Student directory</h1>
          <p>Search and filter the student body to monitor academic progress and workflow status.</p>
        </div>
      </div>

      <div className="info-strip">
        <Users size={22} />
        <div>
          <strong>Centralized student oversight</strong>
          <p>Filter by major, academic standing, or blocking steps to identify students needing coordinator intervention.</p>
        </div>
      </div>

      <section className="data-card">
        <div className="toolbar">
          <StudentSearchBar
            value={query.search}
            onChange={e => updateFilter('search', e.target.value)}
          />
          <StudentFilterPanel
            filters={query}
            setFilters={(f) => setQuery(f)}
            advisors={advisors}
            onClear={clearFilters}
          />
        </div>

        <ResourceState
          loading={resource.loading}
          error={resource.error}
          empty={resource.data?.items?.length === 0}
          emptyText="No students match your current filters."
          retry={resource.reload}
        />

        {!resource.loading && !resource.error && resource.data?.items?.length > 0 && (
          <>
            <div className="table-scroll">
              <StudentDirectoryTable
                students={resource.data.items}
                onSelect={id => navigate(`/coordinator/student/${id}`)}
              />
            </div>
            {resource.data && (
              <Pagination
                data={resource.data}
                page={query.page}
                onPage={page => setQuery(q => ({ ...q, page }))}
              />
            )}
          </>
        )}
      </section>
    </>
  );
}
