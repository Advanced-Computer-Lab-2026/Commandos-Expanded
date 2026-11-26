import PortalState from '../layout/PortalState';
import PortalSelect from '../common/PortalSelect';
import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { courseTypes, courseTypeLabel } from './courseTypes';
import Modal from './Modal';
import { useResource, useSubmission } from './adminHooks';
import { prerequisiteOptions } from '../../api/courseCatalogueApi';
const loadOptions = (_, signal) => prerequisiteOptions(signal);
export default function CourseForm({ course, title, save, onClose, onSuccess }) {
  const options = useResource(loadOptions, {});
  const [prerequisiteSearch, setPrerequisiteSearch] = useState('');
  const [values, setValues] = useState(() => ({
    code: course?.code ?? '', name: course?.name ?? '', creditHours: course?.creditHours ?? '',
    lectureHours: course?.lectureHours ?? 0, tutorialHours: course?.tutorialHours ?? 0, labHours: course?.labHours ?? 0,
    courseType: course?.courseType ?? 'core', faculty: course?.faculty ?? 'MET', major: course?.major ?? 'Both',
    recommendedSemester: course?.recommendedSemester ?? '', offeringSeason: course?.offeringSeason ?? 'Winter',
    prerequisites: course?.prerequisites?.map(p => p._id || p) ?? [],
  }));
  const { busy, error, submit } = useSubmission(onSuccess);
  const change = event => setValues(v => ({ ...v, [event.target.name]: event.target.value }));
  const numeric = ['creditHours', 'lectureHours', 'tutorialHours', 'labHours', 'recommendedSemester'];
  const total = ['lectureHours', 'tutorialHours', 'labHours'].reduce((sum, key) => sum + Number(values[key]), 0);
  const activeOptions = options.data || [];
  const retainedPrerequisites = (course?.prerequisites || []).filter(prerequisite => prerequisite?._id
    && !activeOptions.some(option => option._id === prerequisite._id));
  const prerequisiteChoices = [...activeOptions, ...retainedPrerequisites];
  const availablePrerequisites = prerequisiteChoices.filter(option => option._id !== course?._id);
  const prerequisiteQuery = prerequisiteSearch.trim().toLowerCase();
  const visiblePrerequisites = availablePrerequisites.filter(option => !prerequisiteQuery
    || [option.name, option.code, option._id].some(value => String(value || '').toLowerCase().includes(prerequisiteQuery))
    || String(option.code || '').toLowerCase().replace(/\s+/g, '').includes(prerequisiteQuery.replace(/\s+/g, '')));
  const hoursMismatch = values.creditHours !== '' && Number(values.creditHours) !== total;
  return <Modal title={title} subtitle="Manage core courses, electives and humanities in one catalogue." onClose={onClose} busy={busy} showClose={false}>
    <form className="popup-form" onSubmit={event => { event.preventDefault(); if (hoursMismatch) return; submit(() => save({ ...values, ...Object.fromEntries(numeric.map(key => [key, Number(values[key])])), totalHours: total, ...(course ? { updatedAt: course.updatedAt } : {}) })); }}>
      <div className="popup-hero">
        <span className="popup-hero-badge" aria-hidden="true"><BookOpen size={22} /></span>
        <div><strong>{values.code.trim() || 'New course'}</strong><span>{values.name.trim() || 'Add the course details below'}</span></div>
        <span className="popup-hero-pill">{courseTypeLabel(values.courseType)}</span>
      </div>
      <fieldset disabled={busy} className="popup-fields">
        <section className="popup-card"><h3>Course details</h3><div className="form-grid">
          <label>Course code<input name="code" value={values.code} onChange={change} required maxLength={40} placeholder="CSEN 102" /></label>
          <label>Course type<PortalSelect label="Course type" name="courseType" value={values.courseType} onChange={change}>{courseTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</PortalSelect></label>
          <label className="span-two">Course name<input name="name" value={values.name} onChange={change} required maxLength={200} /></label>
          <label>Faculty<input name="faculty" value={values.faculty} onChange={change} required /></label>
          <label>Major<PortalSelect label="Major" name="major" value={values.major} onChange={change}>{['CS', 'DMET', 'Both', 'None'].map(x => <option key={x}>{x}</option>)}</PortalSelect></label>
        </div></section>
        <section className="popup-card"><h3>Credits and offering</h3><div className="form-grid">
          <label>Credit hours<input name="creditHours" type="number" min="0" step="1" value={values.creditHours} onChange={change} required /></label>
          <label>Recommended semester<input name="recommendedSemester" type="number" min="1" max="10" step="1" value={values.recommendedSemester} onChange={change} required /></label>
          <label className="span-two">Offering season<PortalSelect label="Offering season Both = Winter and Spring. All includes Summer." name="offeringSeason" value={values.offeringSeason} onChange={change}>{['Winter', 'Spring', 'Summer', 'Both', 'All'].map(x => <option key={x}>{x}</option>)}</PortalSelect><small>Both = Winter and Spring. All includes Summer.</small></label>
        </div></section>
        <section className="popup-card"><h3>Weekly contact hours</h3><p>Lecture + tutorial + lab = {total} total hours. This must equal Credit Hours.</p>{hoursMismatch && <p className="form-error" role="alert">Credit hours must equal the sum of lecture, tutorial and lab hours.</p>}<div className="form-grid popup-grid-three">
          {['lectureHours', 'tutorialHours', 'labHours'].map((key, i) => <label key={key}>{['Lecture hours', 'Tutorial hours', 'Lab hours'][i]}<input name={key} type="number" min="0" step="1" value={values[key]} onChange={change} required /></label>)}
        </div></section>
        <section className="popup-card"><h3>Prerequisites</h3><p>Select existing courses. Leave empty if none are required.</p>
          <label className="prerequisite-search">Search prerequisites<input type="search" placeholder="Course name or code, e.g. Database or CSEN 501" value={prerequisiteSearch} onChange={event => setPrerequisiteSearch(event.target.value)} /></label>
          {options.loading ? <PortalState tone="loading" compact title="Loading courses" /> : options.error ? <PortalState tone="error" compact title="Prerequisite courses could not be loaded" description={options.error} actionLabel="Try again" onAction={options.reload} /> :
          <div className="prerequisite-list">{visiblePrerequisites.map(p => <label key={p._id} className="check-label"><input type="checkbox" checked={values.prerequisites.includes(p._id)} onChange={event => setValues(v => ({ ...v, prerequisites: event.target.checked ? [...v.prerequisites, p._id] : v.prerequisites.filter(id => id !== p._id) }))} /> <span><strong>{p.code}</strong> {p.name}{retainedPrerequisites.some(item => item._id === p._id) && <small> (deleted from catalogue; existing prerequisite)</small>}</span></label>)}{!visiblePrerequisites.length && <PortalState compact tone={availablePrerequisites.length ? 'filtered' : 'empty'} title={availablePrerequisites.length ? 'No matching courses' : 'No other courses available'} description={availablePrerequisites.length ? 'Try another course name or code.' : undefined} />}</div>}
        </section>
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="primary" disabled={busy || hoursMismatch || options.loading || !!options.error}>{busy ? 'Saving…' : 'Save course'}</button></footer>
    </form>
  </Modal>;
}
