import { useState } from 'react';
import { Link } from 'react-router-dom';
import client from '../../api/axiosClient';
import { useResource } from '../../components/admin/adminHooks';
import ResourceState, { Pagination } from '../../components/admin/ResourceState';
import StudentSearchBar from '../../components/common/StudentSearchBar';
import StudentFilters from '../../components/common/StudentFilters';

const loadStudents = (params,signal) => client.get('/student-details',{params,signal}).then(response=>response.data);

export default function StudentDirectoryPage({ basePath = '/coordinator/students' }) {
  const [query,setQuery] = useState({
    page: 1,
    search: '',
    searchBy: 'fullName',
    studentType: '',
    major: '',
    academicStanding: '',
    currentSemester: '',
    workflowStatus: '',
    advisingReason: ''
  });


  const resource = useResource(loadStudents, query);

  function filter(key, value) {
    setQuery(previous => ({ ...previous, [key]: value, page: 1 }));
  }

  // Specialized handler for StudentSearchBar which returns { text, searchBy }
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
          <p className="eyebrow">STUDENT MANAGEMENT</p>
          <h1>Students</h1>
          <p>Select a student to view details and manage their advisor.</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: '24px', marginBottom: '24px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          <StudentSearchBar
            value={query.search}
            onChange={handleSearchChange}
          />
          <section className="data-card">
            <ResourceState
              loading={resource.loading}
              error={resource.error}
              empty={resource.data?.items.length === 0}
              emptyText="No students found."
              retry={resource.reload}
            />
            {!resource.loading && !resource.error && resource.data?.items.length > 0 && (
              <div className="table-scroll">
                <table>
                  <caption className="sr-only">Student directory</caption>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Student ID</th>
                      <th>Email</th>
                      <th>Type</th>
                      <th>Major</th>
                      <th>Status</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resource.data.items.map(student => (
                      <tr key={student._id}>
                        <td>{student.fullName}</td>
                        <td>{student.studentId || '—'}</td>
                        <td>{student.email}</td>
                        <td>{student.role}</td>
                        <td>{student.major || 'Undeclared'}</td>
                        <td>{student.isActive ? student.workflowStatus : 'Inactive'}</td>
                        <td>
                          <Link className="text-button" to={basePath + '/' + student._id} aria-label={'View ' + student.fullName}>
                            View details
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {!resource.loading && !resource.error && resource.data && (
              <Pagination
                data={resource.data}
                page={query.page}
                onPage={page => setQuery(previous => ({ ...previous, page }))}
              />
            )}
          </section>
        </div>
        <div className="data-card" style={{ padding: '20px', height: 'fit-content' }}>
          <h3 style={{ marginTop: 0, marginBottom: '16px' }}>Filters</h3>
          <StudentFilters
            filters={query}
            setFilters={(newFilters) => {
              setQuery(prev => ({ ...prev, ...newFilters, page: 1 }));
            }}
            showAdvisorFilter={false}
          />
        </div>
      </div>
    </div>
  );
}
