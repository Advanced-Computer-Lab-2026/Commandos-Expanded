import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getAdvisorStudents } from '../../api/advisorStudentDirectoryApi';
import AdvisingStudentTable from '../../components/advisor/AdvisingStudentTable';
import StudentSearchBar from '../../components/common/StudentSearchBar';
import StudentFilters from '../../components/common/StudentFilters';

export default function AdvisingStudentListPage() {
  const navigate = useNavigate();
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState({ text: '', searchBy: 'fullName' });
  const [filters, setFilters] = useState({
    advisorId: 'all',
    major: '',
    pendingRequestType: '',
  });
  const [pagination, setPagination] = useState({ page: 1, limit: 10 });

  useEffect(() => {
    fetchStudents();
  }, [search, filters, pagination]);

  async function fetchStudents() {
    setLoading(true);
    try {
      const params = {
        search: search.text,
        searchBy: search.searchBy,
        ...filters,
        page: pagination.page,
        limit: pagination.limit,
      };
      const response = await getAdvisorStudents(params);
      setStudents(response.data.items);
      setError(null);
    } catch (err) {
      setError('Failed to load student roster. Please try again.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  const handleStudentClick = (type, studentId) => {
    if (type === 'history') {
      navigate(`/advisor/students/${studentId}/history`);
    } else {
      // Handle cases where only studentId is passed (from the name click)
      const id = typeof type === 'string' && type.length === 24 ? type : studentId;
      navigate(`/advisor/students/${id}`);
    }
  };

  return (
    <div className="advisor-student-directory">
      <div className="page-heading">
        <div>
          <p className="eyebrow">ADVISOR WORKSPACE</p>
          <h1>Advising students</h1>
          <p>View all advising students, including students assigned to other advisors.</p>
        </div>
      </div>

      <div className="advisor-roster-layout">
        <div>
          <StudentSearchBar value={search.text} onChange={setSearch} />
          <AdvisingStudentTable
            students={students}
            onStudentClick={handleStudentClick}
          />

          <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', marginTop: '24px' }}>
            <button
              disabled={pagination.page === 1}
              onClick={() => setPagination(p => ({ ...p, page: p.page - 1 }))}
              className="secondary"
            >
              Previous
            </button>
            <span style={{ alignSelf: 'center' }}>Page {pagination.page}</span>
            <button
              onClick={() => setPagination(p => ({ ...p, page: p.page + 1 }))}
              className="secondary"
            >
              Next
            </button>
          </div>
        </div>

        <div className="data-card advisor-roster-filters" style={{ padding: '20px', height: 'fit-content' }}>
          <h3 style={{ marginTop: 0, marginBottom: '16px' }}>Roster Filters</h3>
          <StudentFilters filters={filters} setFilters={setFilters} showSemesterFilter={false} showPendingRequestFilter />
          <button
            className="secondary"
            style={{ width: '100%', marginTop: '16px' }}
            onClick={() => setFilters({ advisorId: 'all', major: '', pendingRequestType: '', workflowStatus: '', advisingReason: '' })}
          >
            Clear Filters
          </button>
        </div>
      </div>
    </div>
  );
}
