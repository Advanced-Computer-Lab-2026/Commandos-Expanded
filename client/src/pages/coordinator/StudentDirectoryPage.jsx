import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import client from '../../api/axiosClient';
import { useResource } from '../../components/admin/adminHooks';
import ResourceState, { Pagination } from '../../components/admin/ResourceState';
import StudentSearchBar from '../../components/common/StudentSearchBar';
import StudentFilters from '../../components/common/StudentFilters';
import Modal from '../../components/admin/Modal';
import { useAuth } from '../../context/authSession';

const loadStudents = (params, signal) => client.get('/student-details', { params, signal }).then(response => response.data);

export default function StudentDirectoryPage({ basePath = '/coordinator/students' }) {
const navigate = useNavigate();
const { user } = useAuth();

const [query, setQuery] = useState({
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

const [selectedStudent, setSelectedStudent] = useState(null);
const resource = useResource(loadStudents, query);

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
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            className="text-button"
                            onClick={() => setSelectedStudent(student)}
                            style={{ cursor: 'pointer', background: 'none', border: 'none', padding: 0 }}
                          >
                            Quick View
                          </button>
                          <Link className="text-button" to={basePath + '/' + student._id} aria-label={'View ' + student.fullName}>
                            Full Profile
                          </Link>
                        </div>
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

    {selectedStudent && (
      <Modal
        title="Student Detail"
        subtitle={selectedStudent.fullName}
        onClose={() => setSelectedStudent(null)}
      >
        <div className="modal-body">
          <dl className="detail-grid">
            <div><dt>Student ID</dt><dd>{selectedStudent.studentId || '—'}</dd></div>
            <div><dt>Email</dt><dd>{selectedStudent.email || '—'}</dd></div>
            <div><dt>Major</dt><dd>{selectedStudent.major || '—'}</dd></div>
            <div><dt>Semester</dt><dd>{selectedStudent.currentSemester ?? '—'}</dd></div>
            <div><dt>Academic standing</dt><dd>{selectedStudent.academicStanding || '—'}</dd></div>
            <div><dt>Workflow status</dt><dd>{selectedStudent.workflowStatus || '—'}</dd></div>
            <div><dt>Blocking step</dt><dd>{selectedStudent.blockingStep || '—'}</dd></div>
            <div><dt>Last update</dt><dd>{selectedStudent.lastUpdate ? new Date(selectedStudent.lastUpdate).toLocaleString() : '—'}</dd></div>
          </dl>
          <div className="modal-actions">
            <button className="primary" onClick={() => {
              const id = selectedStudent._id;
              setSelectedStudent(null);
              const studentPath = user?.role === 'Administrator' ? '/admin/students' : basePath;
              navigate(`${studentPath}/${id}`);
            }}>
              View Full Profile
            </button>
          </div>
        </div>
      </Modal>
    )}
  </div>
);
}
