import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import StudentSearchBar from '../../components/coordinator/StudentSearchBar';
import StudentFilterPanel from '../../components/coordinator/StudentFilterPanel';
import StudentDirectoryTable from '../../components/coordinator/StudentDirectoryTable';
import { list } from '../../api/studentDirectoryApi';
import Modal from '../../components/admin/Modal';
import { useResource } from '../../components/admin/adminHooks';
import axiosClient from '../../api/axiosClient';

export default function StudentDirectoryPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({
    studentType: '',
    advisor: '',
    major: '',
    semester: '',
    standing: '',
    status: '',
    blockingStep: '',
    accountStatus: ''
  });
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [advisors, setAdvisors] = useState([]);

  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const handler = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(handler);
  }, [search]);

  const resource = useResource(
    (signal) => {
      const queryParams = {
        search: debouncedSearch,
        ...filters
      };
      Object.keys(queryParams).forEach(key => {
        if (!queryParams[key]) delete queryParams[key];
      });
      return list(queryParams, signal);
    },
    { search: debouncedSearch, ...filters }
  );

  const students = resource.data?.items || [];
  const total = resource.data?.total || 0;

  const summary = useMemo(() => {
    const safeStudents = Array.isArray(students) ? students : [];
    return {
      total,
      active: safeStudents.filter(s => s.isActive).length,
      advising: safeStudents.filter(s => s.studentType === 'Advising Student').length,
      normal: safeStudents.filter(s => s.studentType === 'Normal Student').length,
    };
  }, [students, total]);

  useEffect(() => {
    axiosClient.get('/advisors')
      .then(res => setAdvisors(res.data))
      .catch(err => console.error("Failed to fetch advisors:", err));
  }, []);

  const updateFilter = (key, value) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  };

  const clearFilters = () => {
    setFilters({
      studentType: '', advisor: '', major: '', semester: '',
      standing: '', status: '', blockingStep: '', accountStatus: ''
    });
    setSearch('');
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">COORDINATOR MANAGEMENT</p>
          <h1>Students</h1>
          <p>Complete student roster with live workflow status.</p>
        </div>
        <div className="info-strip" style={{ margin: 0, padding: '10px 20px', borderRadius: '8px', display: 'flex', gap: '20px' }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '10px', color: '#6b82a4', fontWeight: '600' }}>TOTAL</span>
            <span style={{ fontSize: '18px', fontWeight: '700', color: '#345b91' }}>{summary.total}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '10px', color: '#6b82a4', fontWeight: '600' }}>ACTIVE</span>
            <span style={{ fontSize: '18px', fontWeight: '700', color: '#345b91' }}>{summary.active}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '10px', color: '#6b82a4', fontWeight: '600' }}>ADVISING</span>
            <span style={{ fontSize: '18px', fontWeight: '700', color: '#345b91' }}>{summary.advising}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '10px', color: '#6b82a4', fontWeight: '600' }}>NORMAL</span>
            <span style={{ fontSize: '18px', fontWeight: '700', color: '#345b91' }}>{summary.normal}</span>
          </div>
        </div>
      </div>

      <section className="data-card">
        <div className="toolbar">
          <StudentSearchBar value={search} onChange={setSearch} />
          <StudentFilterPanel
            filters={filters}
            setFilters={updateFilter}
            advisors={advisors}
            onClear={clearFilters}
          />
        </div>

        <StudentDirectoryTable
          students={students}
          loading={resource.loading}
          error={resource.error}
          onSelect={setSelectedStudent}
          onClearFilters={clearFilters}
        />
      </section>

      {selectedStudent && (
        <Modal
          title="Student Profile"
          subtitle={selectedStudent.fullName}
          onClose={() => setSelectedStudent(null)}
        >
          <div className="modal-body">
            <div className="detail-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px', marginBottom: '24px' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #eef1f6' }}>
                  <span style={{ color: '#8995a8', fontSize: '12px' }}>Student ID</span>
                  <span style={{ fontWeight: '600' }}>{selectedStudent.studentId}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #eef1f6' }}>
                  <span style={{ color: '#8995a8', fontSize: '12px' }}>Email</span>
                  <span style={{ fontWeight: '600' }}>{selectedStudent.email}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #eef1f6' }}>
                  <span style={{ color: '#8995a8', fontSize: '12px' }}>Major</span>
                  <span style={{ fontWeight: '600' }}>{selectedStudent.major}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #eef1f6' }}>
                  <span style={{ color: '#8995a8', fontSize: '12px' }}>Semester</span>
                  <span style={{ fontWeight: '600' }}>{selectedStudent.currentSemester}</span>
                </div>
              </div>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #eef1f6' }}>
                  <span style={{ color: '#8995a8', fontSize: '12px' }}>Academic Standing</span>
                  <span style={{ fontWeight: '600' }}>{selectedStudent.academicStanding}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #eef1f6' }}>
                  <span style={{ color: '#8995a8', fontSize: '12px' }}>Workflow Status</span>
                  <span style={{ fontWeight: '600' }}>{selectedStudent.workflowStatus}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #eef1f6' }}>
                  <span style={{ color: '#8995a8', fontSize: '12px' }}>Blocking Step</span>
                  <span style={{ fontWeight: '600' }}>{selectedStudent.blockingStep || 'None'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #eef1f6' }}>
                  <span style={{ color: '#8995a8', fontSize: '12px' }}>Last Update</span>
                  <span style={{ fontWeight: '600' }}>{selectedStudent.lastUpdate ? new Date(selectedStudent.lastUpdate).toLocaleString() : 'N/A'}</span>
                </div>
              </div>
            </div>
            <div className="modal-actions">
              <button
                className="primary"
                onClick={() => navigate(`/coordinator/students/${selectedStudent._id}`)}
              >
                View Full Profile
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
