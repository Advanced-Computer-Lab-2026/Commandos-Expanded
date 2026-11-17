import PortalSelect from '../common/PortalSelect';
import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import Modal from './Modal';
import { useSubmission } from './adminHooks';
import { hasTermEnded } from './termDates';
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
  const ended = hasTermEnded(term);
  const change = event => setValues(v => ({ ...v, [event.target.name]: event.target.value }));
  return <Modal title={title} subtitle="Define the academic calendar and registration deadlines." onClose={onClose} busy={busy} showClose={!term}>
    <form className="popup-form" onSubmit={event => { event.preventDefault(); if (hasTermEnded(term)) return; submit(() => save({ ...values, ...Object.fromEntries(deadlines.map(([key]) => [key, new Date(values[key]).toISOString()])), ...(term ? { updatedAt: term.updatedAt } : {}) })); }}>
      <div className="popup-hero">
        <span className="popup-hero-badge" aria-hidden="true"><CalendarDays size={22} /></span>
        <div><strong>{values.name.trim() || 'New academic term'}</strong><span>{[values.academicYear.trim(), values.season].filter(Boolean).join(' · ')}</span></div>
        {term?.isCurrent && <span className="term-current-pill">Current</span>}
      </div>
      {ended && <p className="form-error" role="alert">This academic term has ended and can no longer be edited.</p>}
      <fieldset disabled={busy || ended} className="popup-fields">
        <section className="popup-card"><h3>Term details</h3><div className="form-grid">
          <label className="span-two">Term name<input name="name" value={values.name} onChange={change} required maxLength={120} placeholder="Winter 2026" /></label>
          <label>Academic year<input name="academicYear" value={values.academicYear} onChange={change} required pattern="[0-9]{4}/[0-9]{4}" placeholder="2026/2027" /></label>
          <label>Season<PortalSelect label="Season" name="season" value={values.season} onChange={change}>{['Winter', 'Spring', 'Summer'].map(x => <option key={x}>{x}</option>)}</PortalSelect></label>
        </div></section>
        <section className="popup-card"><h3>Term and teaching dates</h3><div className="form-grid">
          {dateFields.map(([key, label]) => <label key={key}>{label}<input type="date" name={key} value={values[key]} onChange={change} required /></label>)}
        </div></section>
        <section className="popup-card"><h3>Action deadlines</h3><p>Times use your local timezone ({Intl.DateTimeFormat().resolvedOptions().timeZone}). Actions close after the selected time.</p><div className="form-grid">
          {deadlines.map(([key, label]) => <label key={key}>{label}<input type="datetime-local" name={key} value={values[key]} onChange={change} required /></label>)}
        </div></section>
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="primary" disabled={busy || ended}>{busy ? 'Saving…' : 'Save term'}</button></footer>
    </form>
  </Modal>;
}
