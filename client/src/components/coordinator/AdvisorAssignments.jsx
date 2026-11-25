import ToolbarSearch from '../layout/ToolbarSearch';
import PageHeader from '../layout/PageHeader';
import RefreshButton from '../layout/RefreshButton';
import { useState } from 'react';
import '../layout/requestFilterToolbar.css';
import client from '../../api/axiosClient';
import { useResource } from '../admin/adminHooks';
import ResourceState, { Pagination } from '../admin/ResourceState';
import AssignAdvisorModal from './AssignAdvisorModal';
import AdvisorResultDialog from './AdvisorResultDialog';

const loadStudents = (params, signal) => client.get('/student-details', { params, signal }).then(response => response.data);

export default function AdvisorAssignments() {
  const [query, setQuery] = useState({ page: 1, search: '', studentType: 'Advising Student' });
  const [selected, setSelected] = useState(null);
  const [result, setResult] = useState(null);
  const resource = useResource(loadStudents, query);

  return <section>
    <PageHeader eyebrow="COORDINATION" title="Student advisor assignments" description="Assign or reassign an advisor while preserving the student’s records and history."
      actions={<RefreshButton disabled={resource.loading} onClick={resource.reload} />} />
    <div className="filter-toolbar advisor-toolbar directory-search-toolbar">
      <div className="filter-toolbar-row">
        <ToolbarSearch hideActions value={query.search} onChange={text => setQuery(previous => ({ ...previous, search: text, page: 1 }))} onSearch={text => setQuery(previous => ({ ...previous, search: text, page: 1 }))} active={Boolean(query.search)}
          label="Search students" placeholder="Search by student name, ID or email" />
      </div>
    </div>
    <div className="data-card advisor-assignments-card">
      <ResourceState loading={resource.loading} error={resource.error} empty={resource.data?.items.length === 0} emptyText="No advising students found." retry={resource.reload} />
      {!resource.loading && !resource.error && resource.data?.items.length > 0 && <div className="table-scroll"><table className="advisor-assignments-table">
        <caption className="sr-only">Advising student advisor assignments</caption>
        <thead><tr><th>Student</th><th>Student ID</th><th>Current advisor</th><th>Action</th></tr></thead>
        <tbody>{resource.data.items.map(student => <tr key={student._id}>
          <td>{student.fullName}<br /><small>{student.email}</small></td><td>{student.studentId || '—'}</td><td>{student.assignedAdvisor?.fullName || 'Unassigned'}</td>
          <td><button type="button" className={student.assignedAdvisor ? 'advisor-reassign-button' : 'primary advisor-assign-button'} aria-label={`${student.assignedAdvisor ? 'Reassign' : 'Assign'} advisor for ${student.fullName}`} onClick={() => setSelected({ ...student, id: student._id, assignedAdvisor: student.assignedAdvisor ? { ...student.assignedAdvisor, id: student.assignedAdvisor._id } : null })}>{student.assignedAdvisor ? 'Reassign advisor' : 'Assign advisor'}</button></td>
        </tr>)}</tbody>
      </table></div>}
      {!resource.loading && !resource.error && resource.data && <Pagination noun="students" data={resource.data} page={query.page} onPage={page => setQuery({ ...query, page })} />}
    </div>
    {selected && <AssignAdvisorModal student={selected} onClose={() => setSelected(null)} onAssigned={result => {
      setSelected(null);
      setResult({ kind: 'assigned', advisor: result.assignedAdvisor, student: result.student, previousAdvisor: result.previousAdvisor });
      resource.reload();
    }} />}
    {result && <AdvisorResultDialog {...result} onClose={() => setResult(null)} />}
  </section>;
}
