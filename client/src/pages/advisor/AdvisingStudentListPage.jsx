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
    advisorId: 'me',
    major: '',
    academicStanding: '',
    currentSemester: '',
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

  const handleStudentClick = (studentId) => {
    navigate(`/coordinator/students/${studentId}`);
  };

  return (
    <div style={{ padding: '24px' }}>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ADVISOR WORKSPACE</p>
          <h1>My Assigned Students</h1>
          <p>Manage and monitor the academic progress of your roster.</p>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: '24px' }}>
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

        <div className="data-card" style={{ padding: '20px', height: 'fit-content' }}>
          <h3 style={{ marginTop: 0, marginBottom: '16px' }}>Roster Filters</h3>
          <StudentFilters filters={filters} setFilters={setFilters} />
          <button
            className="secondary"
            style={{ width: '100%', marginTop: '16px' }}
            onClick={() => setFilters({ advisorId: 'me', major: '', academicStanding: '', currentSemester: '' })}
          >
            Clear Filters
          </button>
        </div>
      </div>
    </div>
  );
}
