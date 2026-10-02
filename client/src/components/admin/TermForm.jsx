import { useState } from 'react';
import Modal from './Modal';
import { useSubmission } from './adminHooks';
const dateFields = [['termStartDate', 'Term start'], ['termEndDate', 'Term end'], ['teachingStartDate', 'Teaching start'], ['teachingEndDate', 'Teaching end']];
const deadlines = [['advisingDeadline', 'Advising deadline'], ['normalStudentSwapDeadline', 'Whole-schedule swap deadline']];
function localDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export default function TermForm({ term, title, save, onClose, onSuccess }) {
  const [values, setValues] = useState(() => ({
    name: term?.name ?? '', academicYear: term?.academicYear ?? '', season: term?.season ?? 'Winter',
    ...Object.fromEntries(dateFields.map(([key]) => [key, term?.[key]?.slice(0, 10) ?? ''])),
    ...Object.fromEntries(deadlines.map(([key]) => [key, localDateTime(term?.[key])])),
  }));
  const { busy, error, submit } = useSubmission(onSuccess);
  const change = event => setValues(v => ({ ...v, [event.target.name]: event.target.value }));
  return <Modal title={title} subtitle="Define the academic calendar and registration deadlines." onClose={onClose} busy={busy}>
    <form onSubmit={event => { event.preventDefault(); submit(() => save({ ...values, ...Object.fromEntries(deadlines.map(([key]) => [key, new Date(values[key]).toISOString()])), ...(term ? { updatedAt: term.updatedAt } : {}) })); }}>
      <fieldset disabled={busy} className="form-grid">
        <label className="span-two">Term name<input name="name" value={values.name} onChange={change} required maxLength={120} placeholder="Winter 2026" /></label>
        <label>Academic year<input name="academicYear" value={values.academicYear} onChange={change} required pattern="[0-9]{4}/[0-9]{4}" placeholder="2026/2027" /></label>
        <label>Season<select name="season" value={values.season} onChange={change}>{['Winter', 'Spring', 'Summer'].map(x => <option key={x}>{x}</option>)}</select></label>
        {dateFields.map(([key, label]) => <label key={key}>{label}<input type="date" name={key} value={values[key]} onChange={change} required /></label>)}
        <div className="form-section span-two"><h3>Action deadlines</h3><p>Times use your local timezone ({Intl.DateTimeFormat().resolvedOptions().timeZone}). Actions close after the selected time.</p></div>
        {deadlines.map(([key, label]) => <label key={key}>{label}<input type="datetime-local" name={key} value={values[key]} onChange={change} required /></label>)}
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save term'}</button></footer>
    </form>
  </Modal>;
}
