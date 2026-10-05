import { semesterSeasonError } from '../../api/semesterSeason';
import { useState } from 'react';
import Modal from '../admin/Modal';
import ResourceState from '../admin/ResourceState';
import { useResource, useSubmission } from '../admin/adminHooks';
import { getTemplateOptions, listTemplateOfferings } from '../../api/scheduleTemplateApi';
import './scheduleTemplates.css';

const components = ['lecture', 'tutorial', 'lab'];
const refId = value => typeof value === 'object' && value !== null ? value._id : value;
const selectionKey = (course, component) => refId(course) + ':' + component;
const slotLabel = slot => `${slot.groupNumber} / ${slot.day} ${slot.startTime}-${slot.endTime} / ${slot.room}`;
const loadOfferings = (params, signal) => params.term ? listTemplateOfferings(params, signal) : Promise.resolve({ items: [] });

export default function TemplateForm({ template, title, save, onClose, onSuccess }) {
  const [values, setValues] = useState(() => ({
    term: refId(template?.term) || '', major: template?.major || 'CS', semester: template?.semester || 1,
    studyGroup: template?.studyGroup || '', isPublished: template?.isPublished || false,
    courseIds: (template?.courseIds || []).map(refId).filter(Boolean),
  }));
  const [selections, setSelections] = useState(() => Object.fromEntries((template?.slots || []).map(slot => [selectionKey(slot.course, slot.componentType), {
    courseOffering: refId(slot.courseOffering), slotId: refId(slot.slotId),
  }])));
  const [formError, setFormError] = useState('');
  const options = useResource(getTemplateOptions, {});
  const offerings = useResource(loadOfferings, { term: values.term, major: values.major, semester: values.semester });
  const { busy, error, submit } = useSubmission(onSuccess);
  const available = offerings.data?.items || [];
  const byCourse = new Map(available.map(offering => [refId(offering.course), offering]));
  const originalCourses = new Map((template?.courseIds || []).filter(Boolean).map(course => [refId(course), course]));
  const courses = [...available.map(offering => offering.course), ...values.courseIds.filter(courseId => !byCourse.has(courseId)).map(courseId => originalCourses.get(courseId) || { _id: courseId, code: 'Unavailable course', name: '' })];
  const terms = options.data?.terms || [];
  const missingTerm = values.term && !terms.some(term => term._id === values.term);

  function change(key, value) { setValues(previous => ({ ...previous, [key]: value })); setFormError(''); }
  function toggleCourse(courseId, checked) {
    setValues(previous => ({ ...previous, courseIds: checked ? [...previous.courseIds, courseId] : previous.courseIds.filter(id => id !== courseId) }));
    if (!checked) setSelections(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => !key.startsWith(courseId + ':'))));
    setFormError('');
  }
  function selectSlot(courseId, component, offering, slotId) {
    const key = selectionKey(courseId, component);
    setSelections(previous => {
      const next = { ...previous };
      if (slotId) next[key] = { courseOffering: offering._id, slotId };
      else delete next[key];
      return next;
    });
    setFormError('');
  }
  function handleSubmit(event) {
    event.preventDefault();
    if (!values.courseIds.length) { setFormError('Select at least one course.'); return; }
    const parityError = semesterSeasonError(values.semester, terms.find(term => term._id === values.term)?.season);
    if (parityError) { setFormError(parityError); return; }
    submit(() => save({ ...values, semester: Number(values.semester), studyGroup: values.studyGroup.trim(),
      slots: Object.entries(selections).filter(([key]) => values.courseIds.some(courseId => key.startsWith(courseId + ':'))).map(([, reference]) => reference),
      ...(template ? { updatedAt: template.updatedAt } : {}),
    }));
  }

  return <Modal title={title} subtitle="Build a standard timetable for a major, semester and study group." onClose={onClose} busy={busy}>
    <form onSubmit={handleSubmit} className="schedule-template-form">
      <fieldset className="form-grid" disabled={busy}>
        <label className="span-two">Academic term<select data-autofocus value={values.term} required onChange={event => change('term', event.target.value)} disabled={options.loading || Boolean(options.error)}>
          <option value="">Select an academic term</option>
          {missingTerm && <option value={values.term}>{template?.term?.name || 'Unavailable term'}</option>}
          {terms.map(term => <option key={term._id} value={term._id}>{term.name} / {term.academicYear}{term.isCurrent ? ' (current)' : ''}</option>)}
        </select></label>
        <label>Major<select value={values.major} onChange={event => change('major', event.target.value)}><option>CS</option><option>DMET</option></select></label>
        <label>Semester<select value={values.semester} onChange={event => change('semester', Number(event.target.value))}>{Array.from({ length: 10 }, (_, index) => <option key={index + 1} value={index + 1} disabled={Boolean(semesterSeasonError(index + 1, terms.find(term => term._id === values.term)?.season))}>{index + 1}</option>)}</select></label>
        <label className="span-two">Study group<input value={values.studyGroup} onChange={event => change('studyGroup', event.target.value)} required maxLength={50} placeholder="G14" /></label>
      </fieldset>
      <ResourceState loading={options.loading} error={options.error} retry={options.reload} />
      <div className="template-course-section">
        <h3>Courses and timetable</h3><p className="help">Select published course offerings for this cohort, then choose their lecture, tutorial and lab groups. Drafts can be saved before all groups are selected.</p>
        {!values.term && <p className="help">Select an academic term to load its published offerings.</p>}
        <ResourceState loading={offerings.loading} error={offerings.error} retry={offerings.reload} />
        {values.term && !offerings.loading && !offerings.error && courses.length === 0 && <p className="help">No published offerings are available for this major and semester in this term.</p>}
        {!offerings.loading && !offerings.error && <fieldset className="template-course-list" disabled={busy}>
          {courses.map(course => {
            const courseId = refId(course), offering = byCourse.get(courseId), selected = values.courseIds.includes(courseId);
            const required = components.filter(component => course[component + 'Hours'] > 0 || selections[selectionKey(courseId, component)]);
            return <section className="template-course" key={courseId}>
              <label className="check-label"><input type="checkbox" checked={selected} onChange={event => toggleCourse(courseId, event.target.checked)} /><span><strong>{course.code}</strong> {course.name}{!offering && <span className="template-warning">Offering unavailable for this cohort. Remove this course or restore an eligible published offering.</span>}</span></label>
              {selected && required.map(component => {
                const reference = selections[selectionKey(courseId, component)];
                const slots = (offering?.slots || []).filter(slot => slot.componentType === component);
                const validReference = reference && reference.courseOffering === offering?._id && slots.some(slot => slot._id === reference.slotId);
                const original = template?.slots?.find(slot => selectionKey(slot.course, slot.componentType) === selectionKey(courseId, component));
                return <label className="template-slot" key={component}>
                  <span className="component-name">{component}{course[component + 'Hours'] > 0 ? '' : ' (no longer required)'}</span>
                  <select value={reference?.slotId || ''} required={values.isPublished && course[component + 'Hours'] > 0} onChange={event => selectSlot(courseId, component, offering, event.target.value)}>
                    <option value="">Choose a {component} group</option>
                    {reference && !validReference && <option value={reference.slotId}>Unavailable selection{original ? ': ' + slotLabel(original) : ''}</option>}
                    {slots.map(slot => <option key={slot._id} value={slot._id}>{slotLabel(slot)}</option>)}
                  </select>
                  {reference && !validReference && <small className="template-warning">Review this selection before saving. Its offering or slot is no longer available.</small>}
                  {!slots.length && !reference && <small>No {component} groups are available in this offering.</small>}
                </label>;
              })}
            </section>;
          })}
        </fieldset>}
      </div>
      <fieldset className="template-publish" disabled={busy}>
        <label className="check-label"><input type="checkbox" checked={values.isPublished} onChange={event => change('isPublished', event.target.checked)} /><span>Publish this template for student assignments</span></label>
        <p className="help">A published template must contain every required course component without timetable clashes. Editing a template applies to future assignments; existing student schedules keep their assigned timetable.</p>
      </fieldset>
      {(formError || error) && <p className="form-error" role="alert">{formError || error}</p>}
      <footer className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="primary" disabled={busy || options.loading || Boolean(options.error) || offerings.loading || Boolean(offerings.error)}>{busy ? 'Saving...' : 'Save template'}</button></footer>
    </form>
  </Modal>;
}
