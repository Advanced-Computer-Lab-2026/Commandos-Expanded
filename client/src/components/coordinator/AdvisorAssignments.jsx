import { useState } from 'react';
import client from '../../api/axiosClient';
import { useResource } from '../admin/adminHooks';
import ResourceState, { Pagination } from '../admin/ResourceState';
import AssignAdvisorModal from './AssignAdvisorModal';
import StudentSearchBar from '../common/StudentSearchBar';

const loadStudents = (params, signal) => client.get('/student-details', { params, signal }).then(response => response.data);

export default function AdvisorAssignments() {
  const [query, setQuery] = useState({ page: 1, search: '', studentType: 'Advising Student' });
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');
  const resource = useResource(loadStudents, query);

  return <section style={{ marginTop: 28 }} aria-labelledby="advisor-assignments-title">
    <div className="page-heading"><div><h2 id="advisor-assignments-title">Student advisor assignments</h2><p>Assign or reassign an advisor while keeping the student's schedule, requests, plans and advisor history.</p></div></div>
    {notice && <p role="status" className="success-message">{notice}</p>}
    <div className="data-card" style={{ padding: '24px' }}>
      <div className="toolbar" style={{ display: 'block', marginBottom: '24px' }}>
        <label className="search-label" style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%', maxWidth: '800px' }}>
          <span style={{ fontSize: '13px', fontWeight: 600, color: '#64748b' }}>Search advising students</span>
          <StudentSearchBar value={query.search}
            onChange={search => setQuery(previous => ({ ...previous, search, page: 1 }))} />
        </label>
      </div>
      <ResourceState loading={resource.loading} error={resource.error} empty={resource.data?.items.length === 0} emptyText="No advising students found." retry={resource.reload} />
      {!resource.loading && !resource.error && resource.data?.items.length > 0 && <div className="table-scroll"><table>
        <caption className="sr-only">Advising student advisor assignments</caption>
        <thead><tr><th>Student</th><th>Student ID</th><th>Current advisor</th><th>Action</th></tr></thead>
        <tbody>{resource.data.items.map(student => <tr key={student._id}>
          <td>{student.fullName}<br /><small>{student.email}</small></td><td>{student.studentId || '—'}</td><td>{student.assignedAdvisor?.fullName || 'Unassigned'}</td>
          <td><button type="button" className="secondary" aria-label={`${student.assignedAdvisor ? 'Reassign' : 'Assign'} advisor for ${student.fullName}`} onClick={() => setSelected({ ...student, id: student._id, assignedAdvisor: student.assignedAdvisor ? { ...student.assignedAdvisor, id: student.assignedAdvisor._id } : null })}>{student.assignedAdvisor ? 'Reassign advisor' : 'Assign advisor'}</button></td>
        </tr>)}</tbody>
      </table></div>}
      {!resource.loading && !resource.error && resource.data && <Pagination data={resource.data} page={query.page} onPage={page => setQuery({ ...query, page })} />}
    </div>
    {selected && <AssignAdvisorModal student={selected} onClose={() => setSelected(null)} onAssigned={result => {
      setSelected(null);
      setNotice(`${result.assignedAdvisor.fullName} is now assigned to ${result.student.fullName}. Schedule, requests, plans and advisor history were preserved.`);
      resource.reload();
    }} />}
  </section>;
}
