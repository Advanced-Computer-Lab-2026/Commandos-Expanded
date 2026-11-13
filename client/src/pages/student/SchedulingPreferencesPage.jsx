import { formatDateTime } from '../../utils/presentation';
import RefreshButton from '../../components/layout/RefreshButton';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ResourceState from '../../components/admin/ResourceState';
import { loadAdvisingResource, saveMySchedulingPreferences } from '../../api/advisingApi';
import { useUnsavedChanges } from '../../components/layout/useUnsavedChanges';
import UnsavedChangesDialog from '../../components/layout/UnsavedChangesDialog';
import { preferenceErrors } from '../../utils/preferenceValidation';
import '../../components/advising/advising.css';

import { useDeadline } from '../../hooks/useDeadline';

const days = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const labels = { preferredDays: 'Preferred days', avoidedDays: 'Avoided days', preferredTimeRanges: 'Preferred time ranges',
  avoidedTimeRanges: 'Avoided time ranges', preferredGroups: 'Preferred groups', desiredDaysOff: 'Desired days off', optionalNote: 'Optional note' };
function fingerprint({ form, order, groupsText }) {
  return JSON.stringify({ form, order, groupsText });
}
function draftFrom(data) {
  const draft = {
    source: data,
    form: Object.fromEntries(Object.keys(labels).map(key => [key, data.preference?.[key] ?? (key === 'optionalNote' ? '' : [])])),
    order: data.priorityOrder || Object.keys(labels),
    groupsText: (data.preference?.preferredGroups || []).join(', '),
  };
  return { ...draft, baseline: fingerprint(draft) };
}
function PreferenceForm({ data, onSaved }) {
  const [draft, setDraft] = useState(() => draftFrom(data));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const inFlight = useRef(false);
  const navigate = useNavigate();
  const dirty = fingerprint(draft) !== draft.baseline;
  // Adopt refreshes only when clean. Dirty edits retain their original term and baseline.
  if (draft.source !== data && !dirty && !busy) setDraft(draftFrom(data));
  const { form, order, groupsText } = draft;
  const termChanged = draft.source.term._id !== data.term._id;
  const errors = preferenceErrors(form);
  const invalid = Object.values(errors).some(messages => messages.length);
  function discard() {
    setDraft(draftFrom(data)); setError(''); setSaved('');
  }
  const guard = useUnsavedChanges(dirty || busy, discard);
  const closed = useDeadline(data.term.advisingDeadline, data.availability);
  const active = order.filter(key => form[key]?.length);
  // Include newly filled categories after the student's existing ranked categories.
  for (const key of Object.keys(labels)) if (form[key]?.length && !active.includes(key)) active.push(key);
  function change(key, value) { setDraft(previous => ({ ...previous, form: { ...previous.form, [key]: value } })); setSaved(''); setError(''); }
  function toggle(key, day) { change(key, form[key].includes(day) ? form[key].filter(item => item !== day) : [...form[key], day]); }
  function move(key, offset) {
    const updated = [...active], index = updated.indexOf(key), destination = index + offset;
    [updated[index], updated[destination]] = [updated[destination], updated[index]];
    setDraft(previous => ({ ...previous, order: updated })); setSaved('');
  }
  async function submit(event) {
    event.preventDefault();
    if (inFlight.current) return;
    if (termChanged) { setError('The academic term changed. Cancel these edits and reopen preferences for the current term.'); return; }
    if (closed) { setError('The advising deadline has passed.'); return; }
    if (invalid) { setError('Resolve the day and time conflicts below before saving.'); return; }
    inFlight.current = true;
    setBusy(true); setError(''); setSaved('');
    try {
      const body = { ...form, priorityRank: data.preference?.priorityRank ?? 1, priorityOrder: active };
      for (const key of ['preferredTimeRanges', 'avoidedTimeRanges']) body[key] = form[key].map(({ startTime, endTime }) => ({ startTime, endTime }));
      const result = await saveMySchedulingPreferences(body);
      const nextData = { ...data, priorityOrder: active, preference: { ...body, ...result.preference } };
      setDraft(draftFrom(nextData));
      onSaved(nextData);
      setSaved(`Preferences saved at ${formatDateTime(result.preference.updatedAt)}.`);
    } catch (failure) { setError(failure.response?.data?.message || 'Could not save preferences.'); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <><form onSubmit={submit} className="data-card" aria-busy={busy}>
    <p className="muted">{draft.source.term.name} · Advising deadline: {formatDateTime(draft.source.term.advisingDeadline)}</p>
    {dirty && draft.source !== data && <p role="status">{termChanged ? 'The current academic term changed. Your edits have been kept, but cannot be submitted for a different term. Cancel to leave this form.' : 'Updated preferences were received. Your unsaved edits have been kept.'}</p>}
    {closed && <p role="status" className="form-error">Submissions are closed for this term.</p>}
    <fieldset disabled={busy || closed || termChanged}>
      <legend>Your scheduling preferences</legend>
      <div className="form-grid">
        {['preferredDays', 'avoidedDays', 'desiredDaysOff'].map(key => <fieldset key={key} aria-describedby={errors[key].length ? `${key}-errors` : undefined}><legend>{labels[key]}</legend>
          <div className="day-options">{days.map(day => <label key={day}><input type="checkbox" checked={form[key].includes(day)} onChange={() => toggle(key, day)} />{day}</label>)}</div>
          {errors[key].length > 0 && <p id={`${key}-errors`} className="form-error" role="alert">{errors[key].join(' ')}</p>}
        </fieldset>)}
        {['preferredTimeRanges', 'avoidedTimeRanges'].map(key => <fieldset key={key} aria-describedby={errors[key].length ? `${key}-errors` : undefined}><legend>{labels[key]}</legend>
          {form[key].map((range, index) => <div key={index} className="range-row">
            <label>From<input type="time" required value={range.startTime} aria-invalid={errors[key].length > 0 || undefined} aria-describedby={errors[key].length ? `${key}-errors` : undefined} onChange={event => change(key, form[key].map((item, i) => i === index ? { ...item, startTime: event.target.value } : item))} /></label>
            <label>To<input type="time" required value={range.endTime} aria-invalid={errors[key].length > 0 || undefined} aria-describedby={errors[key].length ? `${key}-errors` : undefined} onChange={event => change(key, form[key].map((item, i) => i === index ? { ...item, endTime: event.target.value } : item))} /></label>
            <button type="button" className="secondary" aria-label={`Remove ${labels[key]} range ${index + 1}`} onClick={() => change(key, form[key].filter((item, i) => i !== index))}>Remove</button>
          </div>)}
          <button type="button" className="secondary" style={{ marginTop: 10 }} onClick={() => change(key, [...form[key], { startTime: '08:30', endTime: '13:45' }])}>Add range</button>
          {errors[key].length > 0 && <p id={`${key}-errors`} className="form-error" role="alert">{errors[key].join(' ')}</p>}
        </fieldset>)}
        <label>Preferred groups (comma separated)<input value={groupsText} onChange={event => { const value = event.target.value; setDraft(previous => ({ ...previous, groupsText: value, form: { ...previous.form, preferredGroups: value.split(',').map(item => item.trim()).filter(Boolean) } })); setSaved(''); setError(''); }} placeholder="G14, G15" /></label>
        <label>Optional note<textarea rows={3} maxLength={2000} value={form.optionalNote} onChange={event => change('optionalNote', event.target.value)} /></label>
      </div>
      <h3 style={{ marginTop: 20 }}>Priority order</h3>
      <p className="muted">Rank the filled categories, highest priority first. Values within a category have equal priority.</p>
      {!active.length ? <p>No preferences to rank yet.</p> : <ol className="ranking">{active.map((key, index) => <li key={key}><div>
        <span>{labels[key]}</span><span>
          <button type="button" className="secondary" disabled={index === 0} aria-label={`Raise ${labels[key]} priority`} onClick={() => move(key, -1)}>Up</button>{' '}
          <button type="button" className="secondary" disabled={index === active.length - 1} aria-label={`Lower ${labels[key]} priority`} onClick={() => move(key, 1)}>Down</button>
        </span></div></li>)}</ol>}
    </fieldset>
    <div className="actions">
      <button className="primary" type="submit" disabled={busy || closed || termChanged || invalid}>{busy ? 'Saving…' : draft.source.preference ? 'Update preferences' : 'Submit preferences'}</button>
      <button type="button" className="secondary" disabled={busy} onClick={() => guard.request(() => navigate('/student/dashboard'))}>Cancel</button>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {saved && <p role="status">{saved}</p>}
    <div className="info-strip" style={{ marginTop: 18 }}><p>{data.notice}</p></div>
  </form><UnsavedChangesDialog guard={guard} busy={busy} /></>;
}

export default function SchedulingPreferencesPage() {
  const [resource, setResource] = useState({ data: null, loading: true, error: '' });
  const [revision, setRevision] = useState(0);
  const generation = useRef(0);
  const reload = useCallback(() => {
    setResource(previous => ({ ...previous, loading: true, error: '' }));
    setRevision(value => value + 1);
  }, []);
  useEffect(() => {
    const controller = new AbortController(), request = ++generation.current;
    loadAdvisingResource('/advising/me/preferences', controller.signal)
      .then(data => { if (!controller.signal.aborted && request === generation.current) setResource({ data, loading: false, error: '' }); })
      .catch(failure => { if (!controller.signal.aborted && request === generation.current) setResource(previous => ({ ...previous, loading: false, error: failure.response?.data?.message || 'Could not refresh preferences. Your edits have been kept. Try again.' })); });
    return () => controller.abort();
  }, [revision]);
  function acceptSaved(data) {
    generation.current++;
    setResource({ data, loading: false, error: '' });
  }
  useEffect(() => {
    const refresh = () => { if (!document.hidden) reload(); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const timer = setInterval(refresh, 30000);
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); clearInterval(timer); };
  }, [reload]);
  return <div className="advising-content">
    <div className="page-heading"><div><p className="eyebrow">ACADEMIC ADVISING</p><h1>Scheduling preferences</h1><p>Tell your advisor which days, times and groups you prefer.</p></div><RefreshButton label="Refresh preferences" onClick={reload} disabled={resource.loading} /></div>
    <ResourceState {...resource} retry={reload} />
    {resource.data && <PreferenceForm data={resource.data} onSaved={acceptSaved} />}
  </div>;
}
