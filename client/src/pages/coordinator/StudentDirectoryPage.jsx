import { useState } from 'react';
import client from '../../api/axiosClient';
import { useResource } from '../../components/admin/adminHooks';
import { Pagination } from '../../components/admin/ResourceState';
import StudentSearchBar from '../../components/common/StudentSearchBar';
import StudentFilterPanel from '../../components/coordinator/StudentFilterPanel';
import StudentDirectoryTable from '../../components/coordinator/StudentDirectoryTable';
import { listAdvisors } from '../../api/advisorManagementApi';
import { useAuth } from '../../context/authSession';

const loadStudents = (params, signal) => client.get('/student-details', { params, signal }).then(response => response.data);
const loadAdvisors = () => listAdvisors().then(items => items.filter(advisor => advisor.role === 'Advisor'));

export default function StudentDirectoryPage({ basePath = '/coordinator/students' }) {

const { user } = useAuth();

const [query, setQuery] = useState({
  page: 1,
  search: '',
  searchBy: 'fullName',
  studentType: '',
  major: '',
  advisor: '',
  standing: '',
  semester: '',
  status: '',
  blockingStep: '',
  accountStatus: ''
});


const resource = useResource(loadStudents, query);
const advisorResource = useResource(loadAdvisors, {});

function handleSearchChange(searchObj) {
  setQuery(previous => ({
    ...previous,
    search: searchObj.text,
    searchBy: searchObj.searchBy,
    page: 1
  }));
}

return (
  <div className="student-directory">
    <div className="page-heading">
      <div>
        <p className="eyebrow">{user?.role === 'Administrator' ? 'ADMINISTRATION' : 'COORDINATION MANAGEMENT'}</p>
        <h1>Students</h1>
        <p>Find a student by name, email or ID, then open their profile for details.</p>
      </div>
    </div>

    <div className="staff-directory-layout">
      <section className="data-card staff-directory-filter-card" aria-label="Student filters">
        {advisorResource.error && <p className="form-error" role="alert">Unable to load advisor names. <button className="text-button" onClick={advisorResource.reload}>Retry</button></p>}
        <StudentFilterPanel
          filters={query}
          advisors={advisorResource.data || []}
          setFilters={(key, value) => setQuery(previous => ({ ...previous, [key]: value, page: 1, ...(key === 'studentType' ? { status: '', blockingStep: '' } : {}) }))}
          onClear={() => setQuery(previous => ({ page: 1, search: previous.search, searchBy: previous.searchBy, studentType: '', advisor: '', major: '', semester: '', standing: '', status: '', blockingStep: '', accountStatus: '' }))}
        />
      </section>
      <div className="directory-results">
        <div className="data-card directory-search-panel">
        <StudentSearchBar
          value={query.search}
          onChange={handleSearchChange}
        />
        </div>
        <section className="data-card">
          <div className="results-heading"><h2>Student results</h2>{resource.data && <span>{resource.data.total} students found</span>}</div>
          <StudentDirectoryTable
            students={resource.data?.items || []}
            loading={resource.loading}
            error={resource.error}
            onRetry={resource.reload}

            basePath={basePath}
            showAcademicHistory={user?.role === 'Coordinator'}
          />
          {!resource.loading && !resource.error && resource.data && (
            <Pagination
              data={resource.data}
              page={query.page}
              onPage={page => setQuery(previous => ({ ...previous, page }))}
            />
          )}
        </section>
      </div>
    </div>


  </div>
);
}
