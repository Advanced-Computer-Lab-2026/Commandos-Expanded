import SearchAndFilterBar from '../../components/layout/SearchAndFilterBar';
import TableDetailRow from '../../components/layout/TableDetailRow';
import PortalSelect from '../../components/common/PortalSelect';
import TimetableGrid from '../../components/schedule/TimetableGrid';
import { useState } from 'react';
import { CalendarDays, ChevronDown, Plus, Pencil, Users } from 'lucide-react';
import { getTemplateOptions, listScheduleTemplates, getScheduleTemplate } from '../../api/scheduleTemplateApi';
import { useResource } from '../../components/admin/adminHooks';
import ResourceState, { Pagination } from '../../components/admin/ResourceState';
import RecordModal from '../../components/admin/RecordModal';
import CreateTemplateModal from '../../components/coordinator/CreateTemplateModal';
import EditTemplateModal from '../../components/coordinator/EditTemplateModal';
import AssignStudentGroupModal from '../../components/coordinator/AssignStudentGroupModal';
import '../../components/coordinator/scheduleTemplates.css';

export default function ScheduleTemplatesPage() {
  const [query, setQuery] = useState({ page: 1, term: '', major: '', semester: '', isPublished: '' });
  const [modal, setModal] = useState(null), [notice, setNotice] = useState('');
  const templates = useResource(listScheduleTemplates, query);
  const options = useResource(getTemplateOptions, {});
  function filter(key, value) { setQuery(previous => ({ ...previous, [key]: value, page: 1 })); }
  function saved(template) { setModal(null); setNotice(`${template.major} semester ${template.semester} group ${template.studyGroup} template saved${template.isPublished ? ' and published' : ' as a draft'}.`); templates.reload(); }
  function assigned(result) { setModal(null); setNotice(`${result.student.fullName} ${result.previousGroup ? 'reassigned' : 'assigned'} to ${result.student.studyGroup}. Their schedule for this term is processed.`); templates.reload(); }

  return <div className="schedule-templates-page filter-workspace">
    <div className="page-heading"><div><p className="eyebrow">STANDARD SCHEDULES</p><h1>Schedule templates</h1><p>Create and edit group timetables, then assign normal students to their standard group.</p></div><div className="portal-page-actions"><button className="primary" onClick={() => setModal({ kind: 'create' })}><Plus size={18} />Create template</button></div></div>
    {notice && <p className="success-message" role="status">{notice}</p>}
    {options.error && <p className="form-error" role="alert">{options.error} <button className="text-button" onClick={options.reload}>Retry term options</button></p>}
    <section className="data-card">
      <SearchAndFilterBar filterCount={[query.term, query.major, query.semester, query.isPublished].filter(value => Array.isArray(value) ? value.length : value).length} onClear={() => setQuery({ page: 1, term: [], major: [], semester: [], isPublished: [] })}>
        <label>Academic term<PortalSelect label="Academic term" value={query.term} disabled={options.loading || Boolean(options.error)} onChange={event => filter('term', event.target.value)}><option value="">All academic terms</option>{options.data?.terms.map(term => <option key={term._id} value={term._id}>{term.name}</option>)}</PortalSelect></label>
        <label>Major<PortalSelect label="Major" value={query.major} onChange={event => filter('major', event.target.value)}><option value="">All majors</option><option>CS</option><option>DMET</option></PortalSelect></label>
        <label>Semester<PortalSelect label="Semester" value={query.semester} onChange={event => filter('semester', event.target.value)}><option value="">All semesters</option>{Array.from({ length: 10 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</PortalSelect></label>
        <label>Status<PortalSelect label="Status" value={query.isPublished} onChange={event => filter('isPublished', event.target.value)}><option value="">All templates</option><option value="true">Published</option><option value="false">Draft</option></PortalSelect></label>
      </SearchAndFilterBar>
      <ResourceState loading={templates.loading} error={templates.error} empty={templates.data?.items.length === 0} emptyText="No schedule templates found." retry={templates.reload} />
      {!templates.loading && !templates.error && templates.data?.items.length > 0 && <div className="table-scroll"><table>
        <caption className="sr-only">Standard schedule templates by academic term and cohort</caption><thead><tr><th>Term</th><th>Cohort</th><th>Study group</th><th>Courses and timetable</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{templates.data.items.map(template => <TableDetailRow key={template._id}>
          <td>{template.term?.name || 'Unavailable term'}<span className="cell-subtitle">{template.term?.academicYear} / {template.term?.season}</span></td>
          <td>MET {template.major === 'CS' ? 'Computer Science' : 'Digital Media Engineering'}<span className="cell-subtitle">Semester {template.semester}</span></td><td><strong>Group {template.studyGroup}</strong></td>
          <td><span className="template-course-codes">{template.courseIds.map(course => course?.code || 'Unavailable course').join(', ')}</span><details className="template-timetable"><summary><CalendarDays size={14} aria-hidden="true" />{template.slots.length} timetable slots<ChevronDown size={14} className="template-timetable-chevron" aria-hidden="true" /></summary>
            <TimetableGrid slots={template.slots} showCourseName={false} showDaysOff /></details></td>
          <td><span className={'badge ' + (template.isPublished ? 'elective' : '')}>{template.isPublished ? 'Published' : 'Draft'}</span></td>
          <td><div className="template-actions"><button className="secondary" aria-label={`Edit ${template.major} semester ${template.semester} group ${template.studyGroup}`} onClick={() => setModal({ kind: 'edit', id: template._id })}><Pencil size={15} />Edit</button><button className="secondary" disabled={!template.isPublished} title={template.isPublished ? 'Assign or reassign a normal student' : 'Publish the template before assigning students'} onClick={() => setModal({ kind: 'assign', id: template._id })}><Users size={15} />Assign student</button></div></td>
        </TableDetailRow>)}</tbody>
      </table></div>}
      {!templates.loading && !templates.error && templates.data && <Pagination noun="templates" data={templates.data} page={query.page} onPage={page => setQuery(previous => ({ ...previous, page }))} />}
    </section>
    {modal?.kind === 'create' && <CreateTemplateModal onClose={() => setModal(null)} onSuccess={saved} />}
    {modal?.id && <RecordModal key={modal.id + modal.kind} id={modal.id} loader={getScheduleTemplate} onClose={() => setModal(null)}>{template => modal.kind === 'edit' ? <EditTemplateModal template={template} onClose={() => setModal(null)} onSuccess={saved} /> : <AssignStudentGroupModal template={template} onClose={() => setModal(null)} onAssigned={assigned} />}</RecordModal>}
  </div>;
}
