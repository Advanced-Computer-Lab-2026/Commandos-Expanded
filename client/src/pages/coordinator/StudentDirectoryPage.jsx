import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import client from '../../api/axiosClient';
import { useResource } from '../../components/admin/adminHooks';
import { Pagination } from '../../components/admin/ResourceState';
import StudentSearchBar from '../../components/common/StudentSearchBar';
import StudentFilterPanel from '../../components/coordinator/StudentFilterPanel';
import StudentDirectoryTable from '../../components/coordinator/StudentDirectoryTable';
import { listAdvisors } from '../../api/advisorManagementApi';
import Modal from '../../components/admin/Modal';
import { useAuth } from '../../context/authSession';

const loadStudents = (params, signal) => client.get('/student-details', { params, signal }).then(response => response.data);
const loadAdvisors = () => listAdvisors().then(items => items.filter(advisor => advisor.role === 'Advisor'));

export default function StudentDirectoryPage({ basePath = '/coordinator/students' }) {
const navigate = useNavigate();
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

const [selectedStudent, setSelectedStudent] = useState(null);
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
        <section className="data-card">
          <StudentDirectoryTable
            students={resource.data?.items || []}
            loading={resource.loading}
            error={resource.error}
            onRetry={resource.reload}
            onSelect={setSelectedStudent}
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
      <section className="data-card staff-directory-filter-card" aria-label="Student filters">
        {advisorResource.error && <p className="form-error" role="alert">Unable to load advisor names. <button className="text-button" onClick={advisorResource.reload}>Retry</button></p>}
        <StudentFilterPanel
          filters={query}
          advisors={advisorResource.data || []}
          setFilters={(key, value) => setQuery(previous => ({ ...previous, [key]: value, page: 1 }))}
          onClear={() => setQuery(previous => ({ page: 1, search: previous.search, searchBy: previous.searchBy, studentType: '', advisor: '', major: '', semester: '', standing: '', status: '', blockingStep: '', accountStatus: '' }))}
        />
      </section>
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
            {user?.role === 'Coordinator' && (selectedStudent.studentType || selectedStudent.role) === 'Advising Student' && <button className="secondary" onClick={() => {
              const id = selectedStudent._id;
              setSelectedStudent(null);
              navigate(`${basePath}/${id}/history`);
            }}>Academic history</button>}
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
