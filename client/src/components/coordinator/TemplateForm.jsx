import { semesterSeasonError } from '../../api/semesterSeason';
import { useState } from 'react';
import Modal from '../admin/Modal';
import ResourceState from '../admin/ResourceState';
import { useResource, useSubmission } from '../admin/adminHooks';
import { getTemplateOptions, listTemplateOfferings } from '../../api/scheduleTemplateApi';
import './scheduleTemplates.css';

const components = ['lecture', 'tutorial', 'lab'];
const days = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const majorNames = { CS: 'Computer Science', DMET: 'Digital Media Engineering' };
const refId = value => typeof value === 'object' && value !== null ? value._id : value;
const selectionKey = (course, component) => refId(course) + ':' + component;
const slotLabel = slot => `Group ${slot.groupNumber}${slot.tutorialNumber ? ' / Tutorial ' + slot.tutorialNumber : ''} / ${slot.day} ${slot.startTime}-${slot.endTime} / ${slot.room}${slot.instructor ? ' / ' + slot.instructor : ''}`;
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
  const [selectedDays, setSelectedDays] = useState(() => Object.fromEntries((template?.slots || []).map(slot => [selectionKey(slot.course, slot.componentType), slot.day])));
  const options = useResource(getTemplateOptions, {});
  const offerings = useResource(loadOfferings, { term: values.term, major: values.major, semester: values.semester });
  const { busy, error, submit } = useSubmission(onSuccess);
  const available = offerings.data?.items || [];
  const byCourse = new Map(available.map(offering => [refId(offering.course), offering]));
  const originalCourses = new Map((template?.courseIds || []).filter(Boolean).map(course => [refId(course), course]));
  const courses = [...available.map(offering => offering.course), ...values.courseIds.filter(courseId => !byCourse.has(courseId)).map(courseId => originalCourses.get(courseId) || { _id: courseId, code: 'Unavailable course', name: '' })];
  const terms = options.data?.terms || [];
  const missingTerm = values.term && !terms.some(term => term._id === values.term);

  function change(key, value) {
    const cohortChanged = ['term', 'major', 'semester'].includes(key) && value !== values[key];
    setValues(previous => ({ ...previous, [key]: value, ...(cohortChanged ? { courseIds: [] } : {}) }));
    if (cohortChanged) { setSelections({}); setSelectedDays({}); }
    setFormError('');
  }
  function toggleCourse(courseId, checked) {
    setValues(previous => ({ ...previous, courseIds: checked ? [...previous.courseIds, courseId] : previous.courseIds.filter(id => id !== courseId) }));
    if (!checked) setSelections(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => !key.startsWith(courseId + ':'))));
    if (!checked) setSelectedDays(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => !key.startsWith(courseId + ':'))));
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
  function selectDay(courseId, component, day) {
    const key = selectionKey(courseId, component);
    setSelectedDays(previous => ({ ...previous, [key]: day }));
    setSelections(previous => { const next = { ...previous }; delete next[key]; return next; });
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

  return <Modal title={title} subtitle="Choose existing course-offering slots for a standard group timetable." onClose={onClose} busy={busy}>
    <form onSubmit={handleSubmit} className="schedule-template-form">
      <fieldset className="form-grid" disabled={busy}>
        <label className="span-two">Academic term<select data-autofocus value={values.term} required onChange={event => change('term', event.target.value)} disabled={Boolean(template) || options.loading || Boolean(options.error)}>
          <option value="">Select an academic term</option>
          {missingTerm && <option value={values.term}>{template?.term?.name || 'Unavailable term'}</option>}
          {terms.map(term => <option key={term._id} value={term._id}>{term.name} / {term.academicYear}{term.isCurrent ? ' (current)' : ''}</option>)}
        </select></label>
        <label>Major<select value={values.major} disabled={Boolean(template)} onChange={event => change('major', event.target.value)}><option value="CS">Computer Science</option><option value="DMET">Digital Media Engineering</option></select></label>
        <label>Semester<select value={values.semester} disabled={Boolean(template)} onChange={event => change('semester', Number(event.target.value))}>{Array.from({ length: 10 }, (_, index) => <option key={index + 1} value={index + 1} disabled={Boolean(semesterSeasonError(index + 1, terms.find(term => term._id === values.term)?.season))}>{index + 1}</option>)}</select></label>
        <label className="span-two">Study group<input value={values.studyGroup} disabled={Boolean(template)} onChange={event => change('studyGroup', event.target.value)} required maxLength={50} placeholder="1" /></label>
        <p className="span-two template-name-preview">MET {majorNames[values.major]} Semester {values.semester} Group {values.studyGroup.trim() || '…'}</p>
      </fieldset>
      <ResourceState loading={options.loading} error={options.error} retry={options.reload} />
      <div className="template-course-section">
        <h3>Courses and timetable</h3><p className="help">Select a course from its published offering. For each lecture, tutorial or lab, choose a day and an existing slot. Define days, timings and rooms on the Course offerings page before selecting them here. Drafts can be saved before all slots are selected.</p>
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
                const selectedDay = selectedDays[selectionKey(courseId, component)] || '';
                const dayOptions = days.filter(day => slots.some(slot => slot.day === day));
                return <div className="template-slot" key={component}>
                  <strong className="component-name">{component}{course[component + 'Hours'] > 0 ? '' : ' (no longer required)'}</strong>
                  <div className="template-slot-picker">
                  <label>{course.code} {component} day<select value={selectedDay} disabled={!slots.length} onChange={event => selectDay(courseId, component, event.target.value)}>
                    <option value="">Choose a day</option>
                    {selectedDay && !dayOptions.includes(selectedDay) && <option value={selectedDay}>{selectedDay} (unavailable)</option>}
                    {dayOptions.map(day => <option key={day} value={day}>{day}</option>)}
                  </select></label>
                  <label>{course.code} {component} slot<select value={reference?.slotId || ''} disabled={!selectedDay || !offering} required={values.isPublished && course[component + 'Hours'] > 0} onChange={event => selectSlot(courseId, component, offering, event.target.value)}>
                    <option value="">Choose an existing {component} slot</option>
                    {reference && !validReference && <option value={reference.slotId}>Unavailable selection{original ? ': ' + slotLabel(original) : ''}</option>}
                    {slots.filter(slot => slot.day === selectedDay).map(slot => <option key={slot._id} value={slot._id}>{slotLabel(slot)}</option>)}
                  </select></label>
                  </div>
                  {reference && !validReference && <small className="template-warning">Review this selection before saving. Its offering or slot is no longer available.</small>}
                  {!slots.length && !reference && <small>No {component} groups are available in this offering.</small>}
                </div>;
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
