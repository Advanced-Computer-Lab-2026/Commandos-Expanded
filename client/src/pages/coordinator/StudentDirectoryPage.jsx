import { useState } from 'react';
import client from '../../api/axiosClient';
import { useResource } from '../../components/admin/adminHooks';
import { Pagination } from '../../components/admin/ResourceState';
import StudentSearchBar from '../../components/common/StudentSearchBar';
import StudentFilterPanel from '../../components/coordinator/StudentFilterPanel';
import StudentDirectoryTable from '../../components/coordinator/StudentDirectoryTable';
import { listAdvisors } from '../../api/advisorManagementApi';
import { useAuth } from '../../context/authSession';
import FilterDisclosure from '../../components/layout/FilterDisclosure';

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
        <p>Select a student to view details and manage their advisor.</p>
      </div>
    </div>

    <div className="staff-directory-layout">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        <StudentSearchBar
          value={query.search}
          onChange={handleSearchChange}
        />
        <FilterDisclosure label="Filter students" count={['studentType','major','advisor','standing','semester','status','blockingStep','accountStatus'].filter(key => query[key]).length}>
          {advisorResource.error && <p className="form-error" role="alert">Unable to load advisor names. <button className="text-button" onClick={advisorResource.reload}>Retry</button></p>}
          <StudentFilterPanel filters={query} advisors={advisorResource.data || []}
            setFilters={(key,value) => setQuery(previous => ({...previous,[key]:value,page:1,...(key === 'studentType' ? {status:'',blockingStep:''} : {})}))}
            onClear={() => setQuery(previous => ({page:1,search:previous.search,searchBy:previous.searchBy,studentType:'',advisor:'',major:'',semester:'',standing:'',status:'',blockingStep:'',accountStatus:''}))} />
        </FilterDisclosure>
        <section className="data-card">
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
