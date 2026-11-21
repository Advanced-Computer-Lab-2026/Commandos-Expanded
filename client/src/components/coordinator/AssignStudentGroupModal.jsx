import { useState } from 'react';
import Modal from '../admin/Modal';
import ResourceState, { Pagination } from '../admin/ResourceState';
import { useResource, useSubmission } from '../admin/adminHooks';
import { assignStudentGroup, listGroupStudents } from '../../api/scheduleTemplateApi';
import './scheduleTemplates.css';

export default function AssignStudentGroupModal({ template, onClose, onAssigned, initialStudent }) {
  const [query, setQuery] = useState({ page: 1, limit: 20, search: initialStudent?.studentId || initialStudent?.email || '' });
  const [selectedId, setSelectedId] = useState(initialStudent?._id || initialStudent?.id || '');
  const [tutorialNumber, setTutorialNumber] = useState('');
  const students = useResource(listGroupStudents, { ...query, term: template.term?._id || template.term, major: template.major, semester: template.semester });
  const { busy, error, submit } = useSubmission(onAssigned);
  const selected = students.data?.items.find(student => student._id === selectedId);
  const reassignment = Boolean(selected?.studyGroup);
  const alreadyAssigned = student => student.studyGroup === template.studyGroup && student.scheduleStatus === 'Processed' && student.tutorialNumber === tutorialNumber.trim();
  const canSubmit = Boolean(template.isPublished && tutorialNumber.trim() && selected && !alreadyAssigned(selected) && !students.loading && !students.error && !busy);
  function filter(value) { setQuery(previous => ({ ...previous, search: value, page: 1 })); setSelectedId(''); }
  function reloadStudents() { setSelectedId(''); students.reload(); }

  return <Modal title="Assign student to standard group" subtitle={`${template.major} / Semester ${template.semester} / ${template.studyGroup}`} onClose={onClose} busy={busy} showClose={false}>
    <form onSubmit={event => { event.preventDefault(); if (canSubmit) submit(() => assignStudentGroup(template._id, selected._id, { updatedAt: template.updatedAt, expectedGroup: selected.studyGroup ?? null, expectedVersion: selected.scheduleVersion, tutorialNumber: tutorialNumber.trim() })); }}>
      <div className="modal-body template-student-picker">
        <p><strong>{template.term?.name || 'Selected term'}</strong></p><p className="help">Select an active normal student in this major and semester. Enter a tutorial number. Their schedule includes this group’s lectures and only the matching tutorial/lab meetings from its published template. Reassignment replaces their schedule for this term.</p>
        {!template.isPublished && <p className="form-error" role="alert">Publish this template before assigning students.</p>}
        <fieldset disabled={busy || !template.isPublished} className="template-student-fields">
          <label>Tutorial Number<input required type="text" value={tutorialNumber} onChange={event => setTutorialNumber(event.target.value)} placeholder="e.g. 10" /></label>
          <label>Search students<input type="search" data-autofocus placeholder="Name, email or student ID" value={query.search} onChange={event => filter(event.target.value)} /></label>
          <ResourceState loading={students.loading} error={students.error} retry={reloadStudents} />
          {!students.loading && !students.error && students.data?.items.length === 0 && <p className="help">No matching normal students were found.</p>}
          {!students.loading && !students.error && <div className="template-student-list">
            {students.data?.items.map(student => <label className="template-student-option" key={student._id}>
              <input type="radio" name="student" value={student._id} checked={selectedId === student._id} onChange={() => setSelectedId(student._id)} />
              <span><strong>{student.fullName}</strong><small>{student.studentId || student.email}</small><small>{student.studyGroup ? `Current term group: ${student.studyGroup}, tutorial: ${student.tutorialNumber || 'Not set'}` : 'No group assigned for this term'}{alreadyAssigned(student) ? ' (already assigned)' : ''}</small></span>
            </label>)}
          </div>}
          {!students.loading && !students.error && students.data && <Pagination noun="students" data={students.data} page={query.page} onPage={page => { setQuery(previous => ({ ...previous, page })); setSelectedId(''); }} />}
        </fieldset>
        {selected && <p className="help">{reassignment ? `Move ${selected.fullName} from ${selected.studyGroup} to ${template.studyGroup}.` : `Assign ${selected.fullName} to ${template.studyGroup}.`}</p>}
      </div>
      {error && <div className="form-error" role="alert"><p>{error}</p><p>If the template changed, close and reopen this dialog to load its latest timetable.</p><button type="button" className="text-button" disabled={busy} onClick={reloadStudents}>Reload students</button></div>}
      <footer className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="primary" disabled={!canSubmit}>{busy ? 'Assigning...' : reassignment ? 'Reassign student' : 'Assign student'}</button></footer>
    </form>
  </Modal>;
}
