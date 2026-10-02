import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import AdminLayout from '../../components/admin/AdminLayout';
import StudentSearchBar from '../../components/coordinator/StudentSearchBar';
import StudentFilterPanel from '../../components/coordinator/StudentFilterPanel';
import StudentDirectoryTable from '../../components/coordinator/StudentDirectoryTable';
import { list } from '../../api/studentDirectoryApi';
import Modal from '../../components/admin/Modal';
import { useResource } from '../../components/admin/adminHooks';

export default function StudentDirectoryPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({});
  const [selectedStudent, setSelectedStudent] = useState(null);

  // Debounce search
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const handler = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(handler);
  }, [search]);

  // Resource hook for students
  const resource = useResource(
    (signal) => list({ search: debouncedSearch, ...filters }, signal),
    { search: debouncedSearch, ...filters }
  );

  const updateFilter = (key, value) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  };

  const clearFilters = () => {
    setFilters({});
    setSearch('');
  };

  return (
    <AdminLayout>
      <div className="page-heading">
        <div>
          <p className="eyebrow">COORDINATOR MANAGEMENT</p>
          <h1>Students</h1>
          <p>View and filter all students to monitor their advising progress.</p>
        </div>
      </div>

      <section className="data-card">
        <div className="toolbar">
          <StudentSearchBar value={search} onChange={setSearch} />
          <StudentFilterPanel
            filters={filters}
            setFilters={updateFilter}
            advisors={[]} // Advisors fetched via separate API if needed, or passed here
            onClear={clearFilters}
          />
        </div>

        <StudentDirectoryTable
          students={resource.data}
          loading={resource.loading}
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
            <div className="detail-grid">
              <div>
                <dt>Student ID</dt>
                <dd>{selectedStudent.studentId}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{selectedStudent.email}</dd>
              </div>
              <div>
                <dt>Major</dt>
                <dd>{selectedStudent.major}</dd>
              </div>
              <div>
                <dt>Semester</dt>
                <dd>{selectedStudent.currentSemester}</dd>
              </div>
              <div>
                <dt>Standing</dt>
                <dd>{selectedStudent.academicStanding}</dd>
              </div>
              <div>
                <dt>Workflow Status</dt>
                <dd>{selectedStudent.workflowStatus}</dd>
              </div>
              <div>
                <dt>Blocking Step</dt>
                <dd>{selectedStudent.blockingStep || 'None'}</dd>
              </div>
              <div>
                <dt>Last Update</dt>
                <dd>{selectedStudent.lastUpdate ? new Date(selectedStudent.lastUpdate).toLocaleString() : 'N/A'}</dd>
              </div>
            </div>
            <div className="modal-actions">
              <button className="primary" onClick={() => {
                const id = selectedStudent._id;
                setSelectedStudent(null);
                navigate(`/coordinator/students/${id}`);
              }}>
                View Full Profile
              </button>
            </div>
          </div>
        </Modal>
      )}
    </AdminLayout>
  );
}
