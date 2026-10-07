import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/authSession';
import ResourceState, { Pagination } from '../../components/admin/ResourceState';
import { useAdvisingResource } from '../../components/advising/useAdvisingResource';
import '../../components/advising/advising.css';

export default function AdvisingStudentsPage() {
  const { user } = useAuth();
  const base = user.role === 'Coordinator' ? '/coordinator' : '/advisor';
  const [filters, setFilters] = useState({ search: '', major: '', semester: '', standing: '' });
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)), page: String(page) });
  const resource = useAdvisingResource(`/advising/students?${params}`);
  function change(key, value) { setFilters(current => ({ ...current, [key]: value })); setPage(1); }
  return <div className="advising-content">
    <div className="page-heading"><div><p className="eyebrow">ACADEMIC ADVISING</p><h1>Advising students</h1><p>Select a student to inspect their academic and advising details.</p></div></div>
    <section className="data-card"><div className="toolbar advising-filters">
      <label className="search-label">Search by name, GUC email or student ID<input type="search" maxLength={200} value={filters.search} onChange={event => change('search', event.target.value)} /></label>
      <label>Major<select value={filters.major} onChange={event => change('major', event.target.value)}><option value="">All majors</option><option>CS</option><option>DMET</option><option value="unset">Undeclared</option></select></label>
      <label>Semester<select value={filters.semester} onChange={event => change('semester', event.target.value)}><option value="">All semesters</option>{Array.from({ length: 10 }, (_, index) => <option key={index}>{index + 1}</option>)}</select></label>
      <label>Standing<select value={filters.standing} onChange={event => change('standing', event.target.value)}><option value="">All standings</option><option>Good Academic Standing</option><option>Probation</option></select></label>
    </div>
    <ResourceState {...resource} retry={resource.reload} />
    {resource.data && <>
      {!resource.data.items.length ? <p className="resource-state">No advising students match these filters.</p> : <div className="table-scroll"><table><caption className="sr-only">Advising student results</caption>
        <thead><tr><th>Student</th><th>ID</th><th>Major / semester</th><th>Standing</th><th>Advising details</th></tr></thead>
        <tbody>{resource.data.items.map(student => <tr key={student._id}><td>{student.fullName}<span className="cell-subtitle">{student.email}</span></td><td>{student.studentId || 'Not recorded'}</td><td>{student.major || 'Undeclared'} / {student.currentSemester ?? 'Not recorded'}</td><td>{student.academicStanding}</td><td><div className="student-directory-actions">
          <Link className="text-button" to={`${base}/advising-students/${student._id}`}>Open details</Link>
          <Link className="text-button" to={`${base}/students/${student._id}/history`}>Academic history</Link>
          <Link className="text-button" to={`${base}/students/${student._id}/transcript`}>Transcript / PDF</Link>
        </div></td></tr>)}</tbody>
      </table></div>}
      <Pagination data={resource.data} page={page} onPage={setPage} />
    </>}
    </section>
  </div>;
}
