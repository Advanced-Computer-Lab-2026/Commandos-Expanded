import PortalSelect from '../common/PortalSelect';
import { slotAllowsMajor } from '../../utils/slotMajor';
import { sameOfferingGroup } from '../../utils/offeringTracks';
import { offeringSlotsForTemplateGroup, groupTemplateSlots, selectedTemplateReferences, templateMeetingError, templateSelectionKey as selectionKey } from '../../utils/templateSlots';
import { semesterSeasonError } from '../../api/semesterSeason';
import { useState } from 'react';
import { X } from 'lucide-react';
import Modal from '../admin/Modal';
import ResourceState from '../admin/ResourceState';
import { useResource, useSubmission } from '../admin/adminHooks';
import { getTemplateOptions, listTemplateOfferings } from '../../api/scheduleTemplateApi';
import './scheduleTemplates.css';

const components = ['lecture', 'tutorial', 'lab'];
const days = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const majorNames = { CS: 'Computer Science', DMET: 'Digital Media Engineering' };
const refId = value => typeof value === 'object' && value !== null ? value._id : value;
const slotLabel = slot => `Group ${slot.groupNumber}${slot.componentType !== 'lecture' ? ' / Tutorial ' + slot.tutorialNumber : ''} / ${slot.day} ${slot.startTime}-${slot.endTime} / ${slot.room}${slot.instructor ? ' / ' + slot.instructor : ''}`;
const loadOfferings = (params, signal) => params.term && params.studyGroup?.trim() ? listTemplateOfferings(params, signal) : Promise.resolve({ items: [] });

export default function TemplateForm({ template, title, save, onClose, onSuccess }) {
  const [values, setValues] = useState(() => ({
    term: refId(template?.term) || '', major: template?.major || 'CS', semester: template?.semester || 1,
    studyGroup: template?.studyGroup || '', isPublished: template?.isPublished || false,
    courseIds: (template?.courseIds || []).map(refId).filter(Boolean),
  }));
  const [selections, setSelections] = useState(() => groupTemplateSlots(template?.slots || []));
  const [formError, setFormError] = useState('');
  const [selectedDays, setSelectedDays] = useState(() => Object.fromEntries((template?.slots || []).map(slot => [selectionKey(slot.course, slot.componentType), slot.day])));
  const options = useResource(getTemplateOptions, {});
  const offerings = useResource(loadOfferings, { term: values.term, major: values.major, semester: values.semester, studyGroup: values.studyGroup, ...(template ? { templateId: template._id } : {}) });
  const { busy, error, submit } = useSubmission(onSuccess);
  const available = offeringSlotsForTemplateGroup(offerings.data?.items || [], values.studyGroup, values.major, values.semester, values.term);
  const byCourse = new Map(available.map(offering => [refId(offering.course), offering]));
  const originalCourses = new Map((template?.courseIds || []).filter(Boolean).map(course => [refId(course), course]));
  const courses = [...available.map(offering => offering.course), ...values.courseIds.filter(courseId => !byCourse.has(courseId)).map(courseId => originalCourses.get(courseId) || { _id: courseId, code: 'Unavailable course', name: '' })];
  const terms = options.data?.terms || [];
  const missingTerm = values.term && !terms.some(term => term._id === values.term);

  function change(key, value) {
    const cohortChanged = ['term', 'major', 'semester'].includes(key) && value !== values[key];
    setValues(previous => ({ ...previous, [key]: value, ...(cohortChanged ? { courseIds: [] } : {}) }));
    if (cohortChanged || key === 'studyGroup') { setSelections({}); setSelectedDays({}); }
    setFormError('');
  }
  function toggleCourse(courseId, checked) {
    setValues(previous => ({ ...previous, courseIds: checked ? [...previous.courseIds, courseId] : previous.courseIds.filter(id => id !== courseId) }));
    if (!checked) setSelections(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => !key.startsWith(courseId + ':'))));
    if (!checked) setSelectedDays(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => !key.startsWith(courseId + ':'))));
    setFormError('');
  }
  function selectSlot(courseId, component, offering, slotId) {
    if (!slotId) return;
    const key = selectionKey(courseId, component);
    const slot = offering.slots.find(item => item._id === slotId);
    if (!slot || !sameOfferingGroup(slot.groupNumber, values.studyGroup) || !slotAllowsMajor(slot, values.major, offering.eligibleMajorGroups)) {
      setFormError('Choose slots matching the template major, semester and group number.'); return;
    }
    const reference = { courseOffering: offering._id, slotId };
    if (offering.slots.find(slot => slot._id === slotId)?.reservedByOtherTemplate) {
      setFormError('This tutorial/lab group is already selected by another schedule template.'); return;
    }
    const current = selections[key] || [];
    if (current.some(item => item.courseOffering === reference.courseOffering && item.slotId === slotId)) {
      setFormError('The same slot cannot be selected more than once.'); return;
    }
    setSelections(previous => ({ ...previous, [key]: [...(previous[key] || []), reference] }));
    setFormError('');
  }
  function removeSlot(key, slotId) {
    setSelections(previous => ({ ...previous, [key]: previous[key].filter(item => item.slotId !== slotId) }));
    setFormError('');
  }
  function selectDay(courseId, component, day) {
    setSelectedDays(previous => ({ ...previous, [selectionKey(courseId, component)]: day }));
    setFormError('');
  }
  function handleSubmit(event) {
    event.preventDefault();
    if (!values.courseIds.length) { setFormError('Select at least one course.'); return; }
    const parityError = semesterSeasonError(values.semester, terms.find(term => term._id === values.term)?.season);
    if (parityError) { setFormError(parityError); return; }
    const references = selectedTemplateReferences(selections, values.courseIds);
    const meetings = [];
    for (const reference of references) {
      const offering = available.find(item => item._id === reference.courseOffering);
      const slot = offering?.slots.find(item => item._id === reference.slotId);
      if (!slot || !sameOfferingGroup(slot.groupNumber, values.studyGroup)) {
        setFormError('Choose slots matching the template major, semester and group number from eligible published offerings.'); return;
      }
      if (slot.reservedByOtherTemplate) { setFormError('This tutorial/lab group is already selected by another schedule template.'); return; }
      meetings.push({ ...slot, ...reference });
    }
    const meetingError = templateMeetingError(meetings);
    if (meetingError) { setFormError(meetingError); return; }
    if (values.isPublished && values.courseIds.some(courseId => {
      const offering = byCourse.get(courseId);
      const course = offering?.course;
      return !course || components.some(component => course[component + 'Hours'] > 0 &&
        offering.slots.some(slot => slot.componentType === component && sameOfferingGroup(slot.groupNumber, values.studyGroup)) &&
        !selections[selectionKey(courseId, component)]?.length);
    })) { setFormError('Assign every required lecture, tutorial and lab before publishing.'); return; }
    submit(() => save({ ...values, semester: Number(values.semester), studyGroup: values.studyGroup.trim(),
      slots: references,
      ...(template ? { updatedAt: template.updatedAt } : {}),
    }));
  }

  return <Modal title={title} subtitle="Choose courses and slots for this study group." onClose={onClose} busy={busy}>
    <form onSubmit={handleSubmit} className="schedule-template-form">
      <fieldset className="form-grid" disabled={busy}>
        <label className="span-two">Academic term<PortalSelect label="Academic term" data-autofocus value={values.term} required onChange={event => change('term', event.target.value)} disabled={options.loading || Boolean(options.error)}>
          <option value="">Select an academic term</option>
          {missingTerm && <option value={values.term}>{template?.term?.name || 'Unavailable term'}</option>}
          {terms.map(term => <option key={term._id} value={term._id}>{term.name} / {term.academicYear}{term.isCurrent ? ' (current)' : ''}</option>)}
        </PortalSelect></label>
        <label>Major<PortalSelect label="Major" value={values.major} onChange={event => change('major', event.target.value)}><option value="CS">Computer Science</option><option value="DMET">Digital Media Engineering</option></PortalSelect></label>
        <label>Semester<PortalSelect label="Semester" value={values.semester} onChange={event => change('semester', Number(event.target.value))}>{Array.from({ length: 10 }, (_, index) => <option key={index + 1} value={index + 1} disabled={Boolean(semesterSeasonError(index + 1, terms.find(term => term._id === values.term)?.season))}>{index + 1}</option>)}</PortalSelect></label>
        <label className="span-two">Group Number<input value={values.studyGroup} onChange={event => change('studyGroup', event.target.value)} required maxLength={50} placeholder="1" /></label>
        <p className="span-two template-name-preview">MET {majorNames[values.major]} Semester {values.semester} Group {values.studyGroup.trim() || '…'}</p>
      </fieldset>
      <ResourceState loading={options.loading} error={options.error} retry={options.reload} />
      <div className="template-course-section">
        <h3>Courses and timetable</h3>
        <p className="help template-step-help">Select a course, then choose a day and add its slots.</p>
        <details className="template-guidance"><summary>How template slots work</summary><ul>
          <li>Set days, times and rooms in Course offerings first. You can save a draft before every slot is selected.</li>
          <li>Changing the day filters the choices; it does not remove slots already added.</li>
          <li>Lectures and slots eligible for both majors can be shared across templates. Tutorial and lab numbers are reserved per offering, major and study group; different options can run in parallel.</li>
          <li>When a student is assigned, their schedule uses the matching tutorial number.</li>
        </ul></details>
        {!values.term && <p className="help">Select an academic term to load its published offerings.</p>}
        {values.term && !values.studyGroup.trim() && <p className="help">Enter a group number to load only that group’s lecture, tutorial and lab timings.</p>}
        <ResourceState loading={offerings.loading} error={offerings.error} retry={offerings.reload} />
        {values.term && values.studyGroup.trim() && !offerings.loading && !offerings.error && courses.length === 0 && <p className="help">No published offerings are available for this major and semester in this term.</p>}
        {!offerings.loading && !offerings.error && <fieldset className="template-course-list" disabled={busy}>
          {courses.map(course => {
            const courseId = refId(course), offering = byCourse.get(courseId), selected = values.courseIds.includes(courseId);
            const required = components.filter(component => course[component + 'Hours'] > 0 || selections[selectionKey(courseId, component)]?.length);
            return <section className={`template-course${selected ? ' is-selected' : ''}`} key={courseId}>
              <label className="check-label"><input type="checkbox" checked={selected} onChange={event => toggleCourse(courseId, event.target.checked)} /><span><strong>{course.code}</strong> {course.name}{!offering && <span className="template-warning">Offering unavailable for this cohort. Remove this course or restore an eligible published offering.</span>}</span></label>
              {selected && required.map(component => {
                const key = selectionKey(courseId, component);
                const references = selections[key] || [];
                const slots = (offering?.slots || []).filter(slot => slot.componentType === component);
                const selectedDay = selectedDays[selectionKey(courseId, component)] || '';
                const dayOptions = days.filter(day => slots.some(slot => slot.day === day));
                return <div className={`template-slot template-slot--${component}`} key={component}>
                  <strong className="component-name">{component}{course[component + 'Hours'] > 0 ? '' : ' (no longer required)'}</strong>
                  <div className="template-slot-picker">
                  <label>Day<PortalSelect label={`${course.code} ${component} day`} value={selectedDay} disabled={!slots.length} onChange={event => selectDay(courseId, component, event.target.value)}>
                    <option value="">Choose a day</option>
                    {selectedDay && !dayOptions.includes(selectedDay) && <option value={selectedDay}>{selectedDay} (unavailable)</option>}
                    {dayOptions.map(day => <option key={day} value={day}>{day}</option>)}
                  </PortalSelect></label>
                  <label>Add slot<PortalSelect label={`Add ${course.code} ${component} slot`} value="" disabled={!selectedDay || !offering} onChange={event => selectSlot(courseId, component, offering, event.target.value)}>
                    <option value="">Choose a slot to add</option>
                    {slots.filter(slot => slot.day === selectedDay).map(slot => <option key={slot._id} value={slot._id} disabled={slot.reservedByOtherTemplate || references.some(reference => reference.slotId === slot._id)}>{slotLabel(slot)}{slot.reservedByOtherTemplate ? ' (used by another template)' : references.some(reference => reference.slotId === slot._id) ? ' (selected)' : ''}</option>)}
                  </PortalSelect></label>
                  </div>
                  <ul>
                    {references.map(reference => {
                      const slot = slots.find(item => item._id === reference.slotId && reference.courseOffering === offering?._id);
                      const original = template?.slots?.find(item => refId(item.slotId) === reference.slotId && sameOfferingGroup(item.groupNumber, values.studyGroup) && slotAllowsMajor(item, values.major));
                      const shown = slot || original;
                      return <li key={reference.courseOffering + ':' + reference.slotId} className="template-selected-slot">
                        <span className="template-selected-slot-details">
                          {shown ? <><strong>Group {shown.groupNumber}{component !== 'lecture' ? ` · Tutorial ${shown.tutorialNumber}` : ''}</strong><span>{shown.day} · {shown.startTime}–{shown.endTime}</span><small>{shown.room || 'Room not set'}{shown.instructor ? ` · ${shown.instructor}` : ''}</small></> : <strong>Unavailable slot</strong>}
                        </span>
                        <button type="button" className="template-remove-button" onClick={() => removeSlot(key, reference.slotId)} aria-label={`Remove ${course.code} ${component} slot ${shown ? `${shown.day} ${shown.startTime} to ${shown.endTime}` : reference.slotId}`} title="Remove slot"><X size={18} aria-hidden="true" /></button>
                        {!slot && <small className="template-warning">Remove this unavailable selection before saving.</small>}
                      </li>;
                    })}
                  </ul>
                  {!slots.length && <small>No {component} slots are available in this offering. You can save without selecting one.</small>}
                  {values.isPublished && slots.length > 0 && !references.length && <small className="template-warning">Select at least one {component} slot before publishing.</small>}
                </div>;
              })}
            </section>;
          })}
        </fieldset>}
      </div>
      <fieldset className="template-publish" disabled={busy}>
        <label className="check-label"><input type="checkbox" checked={values.isPublished} onChange={event => change('isPublished', event.target.checked)} /><span>Publish this template for student assignments</span></label>
        <p className="help">Publishing needs a clash-free slot for each course component with available slots.</p>
        <details className="template-guidance"><summary>What changes after saving?</summary><ul>
          <li>Components without eligible slots can remain empty.</li>
          <li>Edits affect future assignments. Existing student schedules keep their assigned timetable.</li>
          <li>Move or remove processed assignments before changing the term, major, semester or study group.</li>
        </ul></details>
      </fieldset>
      {(formError || error) && <p className="form-error" role="alert">{formError || error}</p>}
      <footer className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="primary" disabled={busy || options.loading || Boolean(options.error) || offerings.loading || Boolean(offerings.error)}>{busy ? 'Saving...' : 'Save template'}</button></footer>
    </form>
  </Modal>;
}
