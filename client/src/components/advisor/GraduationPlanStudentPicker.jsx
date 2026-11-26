import PortalState from '../layout/PortalState';
import { useState } from 'react';
import { getAdvisorStudents } from '../../api/advisorStudentDirectoryApi';
import { useResource } from '../admin/adminHooks';
import PageNumbers from '../common/PageNumbers';
import ClickableTableRow from '../common/ClickableTableRow';
import ToolbarSearch from '../layout/ToolbarSearch';

const loadStudents = (query, signal) => query.search
  ? getAdvisorStudents(query, signal).then(response => response.data)
  : Promise.resolve({ items:[], total:0, page:1, limit:10 });

export default function GraduationPlanStudentPicker({ value, disabled, onSelect, initialSearch = '' }) {
  const [search, setSearch] = useState(initialSearch);
  const [page, setPage] = useState(1);
  const hasSearch = Boolean(search.trim());
  const resource = useResource(loadStudents, { search:search.trim(), page, limit:10 });
  const data = resource.data;
  return <section className="plan-step-students" aria-label="Select a student">
    <ToolbarSearch hideActions value={search} label="Search advising students" placeholder="Student name, ID or email" onChange={text => { setSearch(text); setPage(1); }} onSearch={text => { setSearch(text); setPage(1); }} />
    {hasSearch && resource.loading && <PortalState tone="loading" compact title="Searching advising students" />}
    {hasSearch && resource.error && <PortalState tone="error" compact title="Student search failed" description={resource.error} actionLabel="Try again" onAction={resource.reload} />}
    {hasSearch && !resource.loading && !resource.error && <>
      <div className="table-scroll"><table className="plan-step-student-table"><caption className="sr-only">Advising students available for graduation planning</caption>
        <thead><tr><th>Student</th><th>Student ID</th><th>Major</th><th>Semester</th><th>Advisor</th></tr></thead>
        <tbody>{data?.items.map(student => <ClickableTableRow key={student._id} disabled={disabled} label={`Select ${student.fullName}`} onOpen={() => onSelect(student)} className={value === student._id ? 'plan-student-selected' : ''} aria-selected={value === student._id}>
          <td><strong>{student.fullName}</strong><span className="cell-subtitle">{student.email}</span></td><td>{student.studentId || 'Not recorded'}</td><td>{student.major || 'Undeclared'}</td><td>{student.currentSemester ?? 'Not recorded'}</td><td>{student.assignedAdvisor?.fullName || 'Unassigned'}</td>
        </ClickableTableRow>)}</tbody>
      </table></div>
      {!data?.items.length && <PortalState tone="filtered" compact title="No matching advising students" />}
      {data && <PageNumbers page={page} total={data.total} limit={data.limit || 10} noun="students" onPage={setPage} disabled={disabled} />}
    </>}
  </section>;
}
