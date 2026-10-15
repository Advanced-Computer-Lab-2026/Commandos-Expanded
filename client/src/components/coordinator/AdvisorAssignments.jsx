import { useState } from 'react';
import client from '../../api/axiosClient';
import { useResource } from '../admin/adminHooks';
import ResourceState, { Pagination } from '../admin/ResourceState';
import AssignAdvisorModal from './AssignAdvisorModal';

const loadStudents = (params, signal) => client.get('/student-details', { params, signal }).then(response => response.data);

export default function AdvisorAssignments() {
  const [query, setQuery] = useState({ page: 1, search: '', studentType: 'Advising Student' });
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');
  const resource = useResource(loadStudents, query);

  return <section aria-labelledby="advisor-assignments-title">
    <div className="page-heading"><div><p className="eyebrow">ADVISING MANAGEMENT</p><h1 id="advisor-assignments-title">Student advisor assignments</h1><p>Assign or reassign an advisor while keeping the student's schedule, requests, plans and advisor history.</p></div></div>
    {notice && <p role="status" className="success-message">{notice}</p>}
    <div className="data-card" style={{ padding: '24px' }}>
      <div className="toolbar" style={{ display: 'block', marginBottom: '24px' }}>
        <div className="search-label" style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%', maxWidth: '800px' }}>
          <span style={{ fontSize: '13px', fontWeight: 600, color: '#64748b' }}>Search advising students</span>
          <div className="assignment-search-fields">
            <select
              aria-label="Search advising students by"
              value={query.searchBy || 'fullName'}
              onChange={e => setQuery({ ...query, searchBy: e.target.value })}
              style={{
                padding: '0 12px',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                fontSize: '14px',
                backgroundColor: 'white',
                cursor: 'pointer',
                width: '180px',
                fontWeight: 500,
                height: '45px',
                boxSizing: 'border-box'
              }}
            >
              <option value="fullName">By Name</option>
              <option value="email">By Email</option>
              <option value="studentId">By Student ID</option>
            </select>
            <input
              aria-label="Search advising students"
              type="search"
              placeholder={`Search by ${query.searchBy === 'fullName' ? 'name' : query.searchBy === 'email' ? 'email' : 'student ID'}...`}
              value={query.search}
              onChange={event => setQuery({ ...query, search: event.target.value, page: 1 })}
              style={{
                flex: 1,
                padding: '0 16px',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                fontSize: '14px',
                boxSizing: 'border-box',
                height: '45px'
              }}
            />
          </div>
        </div>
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
