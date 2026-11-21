import PortalSelect from '../../components/common/PortalSelect';
import { useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import StudentRecordReturnLink from '../../components/layout/StudentRecordReturnLink';
import { CalendarDays, ChevronDown, Plus, Pencil, Users } from 'lucide-react';
import { getTemplateOptions, listScheduleTemplates, getScheduleTemplate } from '../../api/scheduleTemplateApi';
import { useResource } from '../../components/admin/adminHooks';
import ResourceState, { Pagination } from '../../components/admin/ResourceState';
import RecordModal from '../../components/admin/RecordModal';
import RefreshButton from '../../components/layout/RefreshButton';
import CreateTemplateModal from '../../components/coordinator/CreateTemplateModal';
import EditTemplateModal from '../../components/coordinator/EditTemplateModal';
import AssignStudentGroupModal from '../../components/coordinator/AssignStudentGroupModal';
import '../../components/coordinator/scheduleTemplates.css';

const dayOrder = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
// Group a template's slots by weekday (Saturday first) and order each day by start time.
function slotsByDay(slots) {
  const byDay = new Map();
  [...slots].sort((a, b) => String(a.startTime).localeCompare(String(b.startTime))).forEach(slot => byDay.set(slot.day, [...(byDay.get(slot.day) || []), slot]));
  return [...byDay.entries()].sort(([a], [b]) => (dayOrder.indexOf(a) + 1 || 99) - (dayOrder.indexOf(b) + 1 || 99));
}

export default function ScheduleTemplatesPage() {
  const { state } = useLocation();
  const assignmentStudent = state?.assignmentStudent;
  const filterRow = useRef(null);
  const [query, setQuery] = useState({ page: 1, term: '', major: assignmentStudent?.major || '', semester: assignmentStudent?.currentSemester || '', isPublished: assignmentStudent ? 'true' : '' });
  const [modal, setModal] = useState(null), [notice, setNotice] = useState('');
  const templates = useResource(listScheduleTemplates, query);
  const options = useResource(getTemplateOptions, {});
  function filter(key, value) { setQuery(previous => ({ ...previous, [key]: value, page: 1 })); }
  function saved(template) { setModal(null); setNotice(`${template.major} semester ${template.semester} group ${template.studyGroup} template saved${template.isPublished ? ' and published' : ' as a draft'}.`); templates.reload(); }
  function assigned(result) { setModal(null); setNotice(`${result.student.fullName} ${result.previousGroup ? 'reassigned' : 'assigned'} to ${result.student.studyGroup}. Their schedule for this term is processed.`); templates.reload(); }

  return <div className="schedule-templates-page">
    {assignmentStudent && <StudentRecordReturnLink to={`/coordinator/students/${assignmentStudent._id || assignmentStudent.id}`} />}
    <div className="page-heading"><div><p className="eyebrow">STANDARD SCHEDULES</p><h1>{assignmentStudent ? 'Assign schedule template' : 'Schedule templates'}</h1><p>{assignmentStudent ? 'Choose a published timetable for this student.' : 'Create and edit group timetables, then assign normal students to their standard group.'}</p></div><div className="portal-page-actions"><RefreshButton disabled={templates.loading} onClick={() => { templates.reload(); options.reload(); }} /></div></div>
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
        <caption className="sr-only">Standard schedule templates by academic term and cohort</caption><thead><tr><th>Term</th><th>Cohort</th><th>Study group</th><th>Courses and timetable</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{templates.data.items.map(template => <tr key={template._id}>
          <td>{template.term?.name || 'Unavailable term'}<span className="cell-subtitle">{template.term?.academicYear} / {template.term?.season}</span></td>
          <td>MET {template.major === 'CS' ? 'Computer Science' : 'Digital Media Engineering'}<span className="cell-subtitle">Semester {template.semester}</span></td><td><strong>Group {template.studyGroup}</strong></td>
          <td><span className="template-course-codes">{template.courseIds.map(course => course?.code || 'Unavailable course').join(', ')}</span><details className="template-timetable"><summary><CalendarDays size={14} aria-hidden="true" />{template.slots.length} timetable slots<ChevronDown size={14} className="template-timetable-chevron" aria-hidden="true" /></summary>
            {template.slots.length === 0 ? <p className="template-timetable-empty">No groups selected yet.</p> : <div className="template-days">{slotsByDay(template.slots).map(([day, daySlots]) => <div className="template-day" key={day}>
              <span className="template-day-name">{day.slice(0, 3)}</span>
              <ul>{daySlots.map(slot => <li key={slot._id || slot.slotId} className={`template-slot-chip template-slot-chip--${slot.componentType}`}><strong>{slot.course?.code || 'Course'}</strong><em>{slot.componentType} {slot.groupNumber}</em><span>{slot.startTime}–{slot.endTime}{slot.room ? ` · ${slot.room}` : ''}</span></li>)}</ul>
            </div>)}</div>}</details></td>
          <td><span className={'badge ' + (template.isPublished ? 'elective' : '')}>{template.isPublished ? 'Published' : 'Draft'}</span></td>
          <td><div className="template-actions"><button className="secondary" aria-label={`Edit ${template.major} semester ${template.semester} group ${template.studyGroup}`} onClick={() => setModal({ kind: 'edit', id: template._id })}><Pencil size={15} />Edit</button><button className="secondary" disabled={!template.isPublished} title={template.isPublished ? 'Assign or reassign a normal student' : 'Publish the template before assigning students'} onClick={() => setModal({ kind: 'assign', id: template._id })}><Users size={15} />Assign student</button></div></td>
        </tr>)}</tbody>
      </table></div>}
      {!templates.loading && !templates.error && templates.data && <Pagination noun="templates" data={templates.data} page={query.page} onPage={page => setQuery(previous => ({ ...previous, page }))} />}
    </section>
    {modal?.kind === 'create' && <CreateTemplateModal onClose={() => setModal(null)} onSuccess={saved} />}
    {modal?.id && <RecordModal key={modal.id + modal.kind} id={modal.id} loader={getScheduleTemplate} onClose={() => setModal(null)}>{template => modal.kind === 'edit' ? <EditTemplateModal template={template} onClose={() => setModal(null)} onSuccess={saved} /> : <AssignStudentGroupModal initialStudent={assignmentStudent} template={template} onClose={() => setModal(null)} onAssigned={assigned} />}</RecordModal>}
  </div>;
}
