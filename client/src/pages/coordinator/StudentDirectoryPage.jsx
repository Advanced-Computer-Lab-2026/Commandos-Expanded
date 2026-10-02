import React, { useState, useEffect } from 'react';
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

  // Debounce search to prevent API spamming
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const handler = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(handler);
  }, [search]);

  // Resource hook for students
  const resource = useResource(
    (signal) => {
      const queryParams = {
        search: debouncedSearch,
        ...filters
      };
      // Remove empty strings from params
      Object.keys(queryParams).forEach(key => {
        if (!queryParams[key]) delete queryParams[key];
      });
      return list(queryParams, signal);
    },
    { search: debouncedSearch, ...filters }
  );

  const students = resource.data?.items || [];
  const total = resource.data?.total || 0;

  // Computed Summary Strip
  const summary = {
    total,
    active: students.filter(s => s.isActive).length,
    advising: students.filter(s => s.studentType === 'Advising Student').length,
    normal: students.filter(s => s.studentType === 'Normal Student').length,
  };

  // Fetch advisors using axiosClient for JWT attachment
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
        <div className="info-strip">
          <div className="stat-tile">
            <span className="stat-label">Total Students</span>
            <span className="stat-value">{summary.total}</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Active</span>
            <span className="stat-value">{summary.active}</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Advising</span>
            <span className="stat-value">{summary.advising}</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Normal</span>
            <span className="stat-value">{summary.normal}</span>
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
            <div className="detail-grid">
              <div className="detail-column">
                <div className="detail-row">
                  <span className="detail-label">Student ID</span>
                  <span className="detail-value">{selectedStudent.studentId}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Email</span>
                  <span className="detail-value">{selectedStudent.email}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Major</span>
                  <span className="detail-value">{selectedStudent.major}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Semester</span>
                  <span className="detail-value">{selectedStudent.currentSemester}</span>
                </div>
              </div>
              <div className="detail-column">
                <div className="detail-row">
                  <span className="detail-label">Academic Standing</span>
                  <span className="detail-value">{selectedStudent.academicStanding}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Workflow Status</span>
                  <span className="detail-value">{selectedStudent.workflowStatus}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Blocking Step</span>
                  <span className="detail-value">{selectedStudent.blockingStep || 'None'}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Last Update</span>
                  <span className="detail-value">{selectedStudent.lastUpdate ? new Date(selectedStudent.lastUpdate).toLocaleString() : 'N/A'}</span>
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
