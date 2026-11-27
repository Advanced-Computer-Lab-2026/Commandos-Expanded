import ClickableTableRow from '../../components/common/ClickableTableRow';
import TemplateRecordView from '../../components/coordinator/TemplateRecordView';
import PortalSelect from '../../components/common/PortalSelect';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import StudentRecordReturnLink from '../../components/layout/StudentRecordReturnLink';
import { CalendarDays, Plus } from 'lucide-react';
import { getTemplateOptions, listScheduleTemplates, getScheduleTemplate } from '../../api/scheduleTemplateApi';
import { useResource } from '../../components/admin/adminHooks';
import ResourceState, { Pagination } from '../../components/admin/ResourceState';
import RecordModal from '../../components/admin/RecordModal';
import RefreshButton from '../../components/layout/RefreshButton';
import CreateTemplateModal from '../../components/coordinator/CreateTemplateModal';
import AssignStudentGroupModal from '../../components/coordinator/AssignStudentGroupModal';
import '../../components/coordinator/scheduleTemplates.css';

export default function ScheduleTemplatesPage() {
  const { state, pathname, search } = useLocation();
  const assignmentStudent = state?.assignmentStudent;
  const filterRow = useRef(null);
  const [query, setQuery] = useState({ page: 1, term: '', major: assignmentStudent?.major || '', semester: assignmentStudent?.currentSemester || '', isPublished: assignmentStudent ? 'true' : '', ...state?.templateQuery });
  const [modal, setModal] = useState(null), [notice, setNotice] = useState('');
  const templates = useResource(listScheduleTemplates, query);
  const options = useResource(getTemplateOptions, {});
  const reloadTemplates = templates.reload, reloadOptions = options.reload;
  useEffect(() => {
    const reload = () => { reloadTemplates(); reloadOptions(); };
    const savedElsewhere = event => { if (event.key === 'schedule-template-updated') reload(); };
    window.addEventListener('focus', reload); window.addEventListener('storage', savedElsewhere);
    return () => { window.removeEventListener('focus', reload); window.removeEventListener('storage', savedElsewhere); };
  }, [reloadTemplates, reloadOptions]);
  function filter(key, value) { setQuery(previous => ({ ...previous, [key]: value, page: 1 })); }
  function saved(template) { setModal(null); setNotice(`${template.major} semester ${template.semester} group ${template.studyGroup} template saved${template.isPublished ? ' and published' : ' as a draft'}.`); templates.reload(); }
  function assigned(result) { setModal(null); setNotice(`${result.student.fullName} ${result.previousGroup ? 'reassigned' : 'assigned'} to ${result.student.studyGroup}. Their schedule for this term is processed.`); templates.reload(); }

  return <div className="schedule-templates-page">
    {assignmentStudent && <StudentRecordReturnLink to={`/coordinator/students/${assignmentStudent._id || assignmentStudent.id}`} />}
    {assignmentStudent && <>
    <div className="page-heading"><div><p className="eyebrow">STANDARD SCHEDULES</p><h1>{assignmentStudent ? 'Assign schedule template' : 'Schedule templates'}</h1><p>{assignmentStudent ? 'Choose a published timetable for this student.' : 'Create and edit group timetables, then assign normal students to their standard group.'}</p></div><div className="portal-page-actions"><RefreshButton disabled={templates.loading} onClick={() => { templates.reload(); options.reload(); }} /></div></div>
    </>}
    {notice && <p className="success-message" role="status">{notice}</p>}
    {options.error && <p className="form-error" role="alert">{options.error} <button className="text-button" onClick={options.reload}>Retry term options</button></p>}
    {assignmentStudent && <section className="template-student-context" aria-label="Student being assigned">
      <div className="template-student-identity"><span className="template-student-avatar" aria-hidden="true">{assignmentStudent.fullName?.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('')}</span><strong>{assignmentStudent.fullName}</strong><span>Normal Student</span></div>
      <dl><div><dt>Major</dt><dd>{assignmentStudent.major || '—'}</dd></div><div><dt>Semester</dt><dd>{assignmentStudent.currentSemester || '—'}</dd></div></dl>
    </section>}
      <div ref={filterRow} className="toolbar template-toolbar" role="group" aria-label="Template filters">
        <label>Academic term<PortalSelect label="Academic term" value={query.term} disabled={options.loading || Boolean(options.error)} onChange={event => filter('term', event.target.value)}><option value="">All academic terms</option>{options.data?.terms.map(term => <option key={term._id} value={term._id}>{term.name}</option>)}</PortalSelect></label>
        <label>Major<PortalSelect label="Major" value={query.major} onChange={event => filter('major', event.target.value)}><option value="">All majors</option><option>CS</option><option>DMET</option></PortalSelect></label>
        <label>Semester<PortalSelect label="Semester" value={query.semester} onChange={event => filter('semester', event.target.value)}><option value="">All semesters</option>{Array.from({ length: 10 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</PortalSelect></label>
        <label>Status<PortalSelect label="Status" value={query.isPublished} onChange={event => filter('isPublished', event.target.value)}><option value="">All templates</option><option value="true">Published</option><option value="false">Draft</option></PortalSelect></label>
        <button type="button" className="primary template-create-button" onClick={() => setModal({ kind: 'create' })}><Plus size={18} aria-hidden="true" />Create Template</button>
      </div>
    <section className="data-card template-results-card" aria-label="Schedule template results">
      <ResourceState loading={templates.loading} error={templates.error} retry={templates.reload} />
      {!templates.loading && !templates.error && templates.data?.items.length === 0 && <div className="template-empty-state" role="status">
        <CalendarDays size={48} aria-hidden="true" />
        <h2>{query.isPublished === 'true' ? 'No matching published templates' : 'No matching templates'}</h2>
        <p>No {query.isPublished === 'true' ? 'published ' : query.isPublished === 'false' ? 'draft ' : ''}templates were found{query.major ? ` for ${query.major}` : ''}{query.semester ? `, Semester ${query.semester}` : ''}{query.term ? ' in the selected term' : ' across the available terms'}.</p>
        <p>Create a matching template, or adjust the filters to check another term.</p>
        <div className="template-empty-actions"><button type="button" className="primary" onClick={() => setModal({ kind: 'create' })}><Plus size={18} aria-hidden="true" />Create template</button><button type="button" className="secondary" onClick={() => { filterRow.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); filterRow.current?.querySelector('button, select, input')?.focus(); }}>Adjust filters</button></div>
      </div>}
      {!templates.loading && !templates.error && templates.data?.items.length > 0 && <div className="table-scroll"><table>
        <caption className="sr-only">Standard schedule templates by academic term and cohort</caption><thead><tr><th>Term</th><th>Cohort</th><th>Study group</th><th>Courses and timetable</th><th>Status</th></tr></thead>
        <tbody>{templates.data.items.map(template => <ClickableTableRow key={template._id} label={`View ${template.major} semester ${template.semester} group ${template.studyGroup} template`} onOpen={() => setModal({kind:'details',id:template._id})}>
          <td>{template.term?.name || 'Unavailable term'}<span className="cell-subtitle">{template.term?.academicYear} / {template.term?.season}</span></td>
          <td>MET {template.major === 'CS' ? 'Computer Science' : 'Digital Media Engineering'}<span className="cell-subtitle">Semester {template.semester}</span></td><td><strong>Group {template.studyGroup}</strong></td>
          <td><span className="template-course-codes">{template.courseIds.map(course => course?.code || 'Unavailable course').join(', ')}</span><button type="button" className="text-button template-timetable-button" aria-label={`View ${template.slots.length} timetable slots for group ${template.studyGroup}`} onClick={() => setModal({kind:'timetable',id:template._id})}><CalendarDays size={14} aria-hidden="true" />{template.slots.length} timetable slots</button></td>
          <td><span className={'badge ' + (template.isPublished ? 'elective' : '')}>{template.isPublished ? 'Published' : 'Draft'}</span></td>

        </ClickableTableRow>)}</tbody>
      </table></div>}
      {!templates.loading && !templates.error && templates.data && <Pagination noun="templates" data={templates.data} page={query.page} onPage={page => setQuery(previous => ({ ...previous, page }))} />}
    </section>
    {modal?.kind === 'create' && <CreateTemplateModal onClose={() => setModal(null)} onSuccess={saved} />}
    {modal?.id && <RecordModal key={modal.id + modal.kind} id={modal.id} loader={getScheduleTemplate} onClose={() => setModal(null)}>{template => ['details','timetable'].includes(modal.kind) ? <TemplateRecordView editReturnState={{pathname,search,state:{...state,templateQuery:query}}} template={template} timetable={modal.kind === 'timetable'} onClose={() => setModal(null)} onAssign={() => setModal({kind:'assign',id:template._id})} /> : <AssignStudentGroupModal initialStudent={assignmentStudent} template={template} onClose={() => setModal(null)} onAssigned={assigned} />}</RecordModal>}
  </div>;
}
