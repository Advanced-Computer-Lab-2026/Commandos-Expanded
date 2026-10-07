import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getAdvisorStudents } from '../../api/advisorStudentDirectoryApi';
import AdvisingStudentTable from '../../components/advisor/AdvisingStudentTable';
import StudentSearchBar from '../../components/common/StudentSearchBar';
import { useAuth } from '../../context/authSession';
import StudentFilters from '../../components/common/StudentFilters';

export default function AdvisingStudentListPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const base = user.role === 'Coordinator' ? '/coordinator' : '/advisor';
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState({ text: '', searchBy: 'fullName' });
  const [filters, setFilters] = useState({
    advisorId: 'all',
    major: '',
    pendingRequestType: '',
    workflowStatus: '',
    advisingReason: '',
  });
  const [pagination, setPagination] = useState({ page: 1, limit: 10 });

  const [total, setTotal] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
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
    setLoading(true); setError(null);
    setSearch(value); setPagination(p => ({ ...p, page: 1 }));
  }
  function changeFilters(value) {
    setLoading(true); setError(null);
    setFilters(value); setPagination(p => ({ ...p, page: 1 }));
  }
  function changePage(page) {
    setLoading(true); setError(null);
    setPagination(p => ({ ...p, page }));
  }

  const handleStudentClick = (type, studentId) => {
    if (type === 'history') {
      navigate(`${base}/students/${studentId}/history`);
    } else if (type === 'transcript') {
      navigate(`${base}/students/${studentId}/transcript`);
    } else {
      // Handle cases where only studentId is passed (from the name click)
      const id = typeof type === 'string' && type.length === 24 ? type : studentId;
      navigate(`${base}/advising-students/${id}`);
    }
  };

  return (
    <div className="advisor-student-directory">
      <div className="page-heading">
        <div>
          <p className="eyebrow">{user.role === 'Coordinator' ? 'COORDINATOR WORKSPACE' : 'ADVISOR WORKSPACE'}</p>
          <h1>Advising students</h1>
          <p>View all advising students, including students assigned to other advisors.</p>
        </div>
      </div>

      <div className="advisor-roster-layout">
        <div>
          <StudentSearchBar value={search.text} onChange={changeSearch} />
          {loading && <p role="status">Loading students…</p>}
          {error && <p role="alert">{error} <button onClick={() => { setLoading(true); setError(null); setReloadKey(k => k + 1); }}>Retry</button></p>}
          {!loading && !error && <AdvisingStudentTable
            students={students}
            onStudentClick={handleStudentClick}
          />}
          {!loading && !error && !students.length && <p>No students found.</p>}

          <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', marginTop: '24px' }}>
            <button
              disabled={loading || pagination.page === 1}
              onClick={() => changePage(pagination.page - 1)}
              className="secondary"
            >
              Previous
            </button>
            <span style={{ alignSelf: 'center' }}>Page {pagination.page}</span>
            <button
              disabled={loading || pagination.page * pagination.limit >= total}
              onClick={() => changePage(pagination.page + 1)}
              className="secondary"
            >
              Next
            </button>
          </div>
        </div>

        <div className="data-card advisor-roster-filters" style={{ padding: '20px', height: 'fit-content' }}>
          <h3 style={{ marginTop: 0, marginBottom: '16px' }}>Roster Filters</h3>
          <StudentFilters filters={filters} setFilters={changeFilters} showSemesterFilter={false} showPendingRequestFilter showMyStudents={user.role === 'Advisor'} />
          <button
            className="secondary"
            style={{ width: '100%', marginTop: '16px' }}
            onClick={() => changeFilters({ advisorId: 'all', major: '', pendingRequestType: '', workflowStatus: '', advisingReason: '' })}
          >
            Clear Filters
          </button>
        </div>
      </div>
    </div>
  );
}
