import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { UsersRound } from 'lucide-react';
import StudentSearchBar from '../../components/coordinator/StudentSearchBar';
import StudentFilterPanel from '../../components/coordinator/StudentFilterPanel';
import StudentDirectoryTable from '../../components/coordinator/StudentDirectoryTable';
import { listStudents } from '../../api/studentDirectoryApi';
import { listAdvisors } from '../../api/advisorManagementApi';
import Modal from '../../components/admin/Modal';
import { useAuth } from '../../context/authSession';

const emptyFilters = {
  search: '',
  studentType: '',
  advisor: '',
  major: '',
  semester: '',
  standing: '',
  status: '',
  blockingStep: '',
  accountStatus: '',
};

function getErrorMessage(error) {
  const status = error.response?.status;
  if (status === 401) return 'Session expired. Please log in.';
  if (status === 403) return 'You do not have permission to view this page.';
  if (status === 500) {
    return error.response.data?.error || error.response.data?.message || 'Server error.';
  }
  return error.response?.data?.error || error.response?.data?.message || error.message || 'Failed to load students.';
}

export default function StudentDirectoryPage({ basePath = '/coordinator/students' }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [filters, setFilters] = useState(emptyFilters);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [students, setStudents] = useState([]);
  const [advisors, setAdvisors] = useState([]);
  const [advisorError, setAdvisorError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    let active = true;
    listAdvisors()
      .then(result => {
        if (active) setAdvisors(Array.isArray(result) ? result : []);
      })
      .catch(loadError => {
        if (active) setAdvisorError(getErrorMessage(loadError));
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(filters.search), 300);
    return () => clearTimeout(timer);
  }, [filters.search]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const query = {
      search: debouncedSearch,
      studentType: filters.studentType,
      advisor: filters.advisor,
      major: filters.major,
      semester: filters.semester,
      standing: filters.standing,
      status: filters.status,
      blockingStep: filters.blockingStep,
      accountStatus: filters.accountStatus,
    };
    const onlyUnassigned = query.advisor === 'unassigned';
    const onlyUnblocked = query.blockingStep === '—';
    if (onlyUnassigned) delete query.advisor;
    if (onlyUnblocked) delete query.blockingStep;
    Object.keys(query).forEach(key => {
      if (query[key] === '') delete query[key];
    });

    setLoading(true);
    setError(null);
    listStudents(query, controller.signal)
      .then(result => {
        if (!active) return;
        const items = Array.isArray(result)
          ? result
          : Array.isArray(result?.items)
            ? result.items
            : [];
        const filteredItems = items.filter(student => {
          if (onlyUnassigned && student.assignedAdvisor) return false;
          if (onlyUnblocked && student.blockingStep) return false;
          return true;
        });
        setStudents(filteredItems.map(student => {
          const assignedAdvisor = student.assignedAdvisor;
          if (!assignedAdvisor || typeof assignedAdvisor === 'object') return student;
          const advisor = advisors.find(item => String(item._id) === String(assignedAdvisor));
          return advisor ? { ...student, assignedAdvisor: advisor } : student;
        }));
      })
      .catch(loadError => {
        if (!active || loadError.name === 'CanceledError' || loadError.code === 'ERR_CANCELED') return;
        setError(getErrorMessage(loadError));
        setStudents([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    advisors,
    debouncedSearch,
    filters.studentType,
    filters.advisor,
    filters.major,
    filters.semester,
    filters.standing,
    filters.status,
    filters.blockingStep,
    filters.accountStatus,
  ]);

  function updateFilter(key, value) {
    setFilters(current => ({ ...current, [key]: value }));
  }

  const clearFilters = () => {
    setFilters({ ...emptyFilters });
    setSelectedStudent(null);
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">{user?.role === 'Administrator' ? 'ACADEMIC MANAGEMENT' : 'COORDINATOR MANAGEMENT'}</p>
          <h1>Students</h1>
          <p>Complete student roster with live workflow status.</p>
        </div>
      </div>
      <div className="info-strip">
        <UsersRound size={22} />
        <div>
          <strong>A clear view of student progress</strong>
          <p>Review advising standing, workflow status, and schedules in one place.</p>
        </div>
      </div>

      <section className="data-card">
        <div className="toolbar">
          <label className="search-label">
            Search students
            <StudentSearchBar
              value={filters.search}
              onChange={value => updateFilter('search', value)}
            />
          </label>
        </div>
        <StudentFilterPanel
          filters={filters}
          setFilters={updateFilter}
          advisors={advisors}
          onClear={clearFilters}
        />
        {advisorError && <p className="page-note" role="status">Advisor options unavailable: {advisorError}</p>}
        <StudentDirectoryTable
          students={students}
          loading={loading}
          error={error}
          onSelect={setSelectedStudent}
        />
      </section>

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
    </>
  );
}
