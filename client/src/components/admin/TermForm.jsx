import PortalSelect from '../common/PortalSelect';
import { useId, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import Modal from './Modal';
import { useSubmission } from './adminHooks';
import { hasTermEnded } from './termDates';
import { cairoWallTime, cairoDeadlineISO, confirmTermDate, suggestTermIdentity, termFormErrors } from './termFormRules';
const dateFields = [['termStartDate', 'Term start'], ['termEndDate', 'Term end'], ['teachingStartDate', 'Teaching start'], ['teachingEndDate', 'Teaching end']];
const deadlines = [['advisingDeadline', 'Advising deadline'], ['normalStudentSwapDeadline', 'Swap deadline']];

export default function TermForm({ term, initialValues, title, save, onClose, onSuccess }) {
  const initial = initialValues || term;
  const id = useId();
  const [custom, setCustom] = useState(() => {
    const suggested = suggestTermIdentity(initial?.season, initial?.termStartDate?.slice(0, 10));
    return { name: !!initial?.name && initial.name !== suggested?.name, academicYear: !!initial?.academicYear && initial.academicYear !== suggested?.academicYear };
  });
  const [values, setValues] = useState(() => ({
    name: initial?.name ?? '', academicYear: initial?.academicYear ?? '', season: initial?.season ?? 'Winter',
    ...Object.fromEntries(dateFields.map(([key]) => [key, initial?.[key]?.slice(0, 10) ?? ''])),
    ...Object.fromEntries(deadlines.map(([key]) => [key, cairoWallTime(initial?.[key])])),
  }));
  const { busy, error, submit } = useSubmission(onSuccess);
  const ended = hasTermEnded(term);
  const errors = termFormErrors(values);
  const invalid = Object.keys(errors).length > 0;
  function change(name, value) {
    if (name === 'name' || name === 'academicYear') setCustom(previous => ({ ...previous, [name]: !!value }));
    setValues(previous => {
      const next = { ...previous, [name]: value };
      if (name === 'season' || name === 'termStartDate') {
        const suggested = suggestTermIdentity(next.season, next.termStartDate);
        if (suggested) for (const key of ['name', 'academicYear']) if (!custom[key]) next[key] = suggested[key];
      }
      return next;
    });
  }
  const descriptions = key => [`${id}-${key}-confirmation`, ...(errors[key] ? [`${id}-${key}-error`] : [])].join(' ');
  const feedback = key => <>
    <small className="term-date-confirmation" id={`${id}-${key}-confirmation`} aria-live="polite">{confirmTermDate(values[key]) || 'Choose a date; a day-first confirmation appears here.'}</small>
    {errors[key] && <small className="term-field-error" id={`${id}-${key}-error`} role="status">{errors[key]}</small>}
  </>;
  return <Modal title={title} subtitle={initialValues ? 'Dates have been moved forward one year. Review all values before saving.' : 'Define the academic calendar and registration deadlines.'} onClose={onClose} busy={busy} showClose={!term}>
    <form className="popup-form academic-term-form" onSubmit={event => {
      event.preventDefault(); if (hasTermEnded(term) || invalid) return;
      submit(() => save({ ...values, ...Object.fromEntries(deadlines.map(([key]) => [key, cairoDeadlineISO(values[key], initial?.[key])])), ...(term ? { updatedAt: term.updatedAt } : {}) }));
    }}>
      {term && <div className="popup-hero">
        <span className="popup-hero-badge" aria-hidden="true"><CalendarDays size={22} /></span>
        <div><strong>{values.name.trim() || 'New academic term'}</strong><span>{[values.academicYear.trim(), values.season].filter(Boolean).join(' · ')}</span></div>
        {term?.isCurrent && <span className="term-current-pill">Current</span>}
      </div>}
      {ended && <p className="form-error" role="alert">This academic term has ended and can no longer be edited.</p>}
      <fieldset disabled={busy || ended} className="popup-fields">
        {term && <p className="term-form-guidance">All fields are required, including both deadlines for every season. Confirm the day-first dates shown below each field.</p>}
        <section className="popup-card"><h3>Term details</h3><div className="form-grid">
          <label className="span-two">Term name<input name="name" value={values.name} onChange={event => change('name', event.target.value)} required maxLength={120} placeholder="Winter 2026" /><small>Suggested from season and term start; you can edit it.</small></label>
          <label>Academic year<input name="academicYear" value={values.academicYear} onChange={event => change('academicYear', event.target.value)} required pattern="[0-9]{4}/[0-9]{4}" placeholder="2026/2027" aria-invalid={!!errors.academicYear} aria-describedby={`${id}-year-help`} /><small id={`${id}-year-help`} className={errors.academicYear ? 'term-field-error' : ''}>{errors.academicYear || 'Academic years start with Winter. Editable.'}</small></label>
          <label>Season<PortalSelect label="Season" name="season" value={values.season} onChange={event => change('season', event.target.value)}>{['Winter', 'Spring', 'Summer'].map(value => <option key={value}>{value}</option>)}</PortalSelect></label>
        </div></section>
        <section className="popup-card"><h3>Term and teaching dates</h3><div className="form-grid">
          {dateFields.map(([key, label]) => <label key={key}>{label}<input type="date" name={key} value={values[key]} onChange={event => change(key, event.target.value)} required aria-invalid={!!errors[key]} aria-describedby={descriptions(key)} />{feedback(key)}</label>)}
        </div></section>
        <section className="popup-card"><h3>Action deadlines</h3><p>All cutoff times use Africa/Cairo and a 24-hour clock. New dates default to 23:59. Swap deadline applies to exchanging an entire schedule.</p><div className="form-grid">
          {deadlines.map(([key, label]) => {
            const [day = '', time = '23:59'] = values[key].split('T');
            return <div key={key} className="term-deadline-field">
              <span className="term-field-label">{label}</span>
              <div className="term-deadline-inputs">
                <label>Date<input type="date" name={`${key}-date`} value={day} required aria-label={`${label} date`} aria-invalid={!!errors[key]} aria-describedby={descriptions(key)} onChange={event => change(key, event.target.value ? `${event.target.value}T${time || '23:59'}` : '')} /></label>
                <label>Time (24h)<input type="text" name={`${key}-time`} value={time} maxLength={5} pattern="([01][0-9]|2[0-3]):[0-5][0-9]" placeholder="23:59" required aria-label={`${label} time in Africa/Cairo, HH:mm`} aria-invalid={!!errors[key]} aria-describedby={descriptions(key)} onChange={event => change(key, `${day}T${event.target.value}`)} /></label>
              </div>{feedback(key)}
            </div>;
          })}
        </div></section>
        {invalid && <p className="term-validation-summary" role="status">Correct the highlighted date or academic year issues before saving.</p>}
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="primary" disabled={busy || ended || invalid}>{busy ? 'Saving...' : 'Save term'}</button></footer>
    </form>
  </Modal>;
}
