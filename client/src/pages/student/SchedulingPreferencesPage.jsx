import { formatDateTime } from '../../utils/presentation';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import ResourceState from '../../components/admin/ResourceState';
import { useAdvisingResource } from '../../components/advising/useAdvisingResource';
import { saveMySchedulingPreferences } from '../../api/advisingApi';
import '../../components/advising/advising.css';
import './schedulingPreferences.css';

import { useDeadline } from '../../hooks/useDeadline';

const days = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const dayKeys = ['preferredDays', 'avoidedDays', 'desiredDaysOff'];
const labels = { preferredDays: 'Preferred days', avoidedDays: 'Avoided days', preferredTimeRanges: 'Preferred time ranges',
  avoidedTimeRanges: 'Avoided time ranges', preferredGroups: 'Preferred groups', desiredDaysOff: 'Desired days off', optionalNote: 'Optional note' };
function PreferenceForm({ data }) {
  const navigate = useNavigate();
  // A Friday saved before it stopped being an option is dropped, so it cannot stay selected out of sight.
  const initial = (key, preference = data.preference) => { const value = preference?.[key] ?? (key === 'optionalNote' ? '' : []); return dayKeys.includes(key) ? value.filter(day => days.includes(day)) : value; };
  const [form, setForm] = useState(() => Object.fromEntries(Object.keys(labels).map(key => [key, initial(key)])));
  const [order, setOrder] = useState(() => data.priorityOrder || Object.keys(labels));
  const [groupsText, setGroupsText] = useState(() => (data.preference?.preferredGroups || []).join(', '));
  const [saved, setSaved] = useState(() => ({ preference: data.preference, priorityOrder: data.priorityOrder || Object.keys(labels) }));
  const [submitted, setSubmitted] = useState(Boolean(data.preference));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(() => !data.preference);
  const [savedAt, setSavedAt] = useState(() => data.preference?.updatedAt ?? null);
  const closed = useDeadline(data.term.advisingDeadline, data.availability);
  const active = order.filter(key => form[key]?.length);
  // Include newly filled categories after the student's existing ranked categories.
  for (const key of Object.keys(labels)) if (form[key]?.length && !active.includes(key)) active.push(key);
  function change(key, value) { setForm(previous => ({ ...previous, [key]: value })); }
  function toggle(key, day) { change(key, form[key].includes(day) ? form[key].filter(item => item !== day) : [...form[key], day]); }
  function move(key, offset) {
    const updated = [...active], index = updated.indexOf(key), destination = index + offset;
    [updated[index], updated[destination]] = [updated[destination], updated[index]];
    setOrder(updated);
  }
  function cancel() {
    if (!saved.preference) { navigate('/student/dashboard'); return; }
    setForm(Object.fromEntries(Object.keys(labels).map(key => [key, initial(key, saved.preference)])));
    setOrder(saved.priorityOrder);
    setGroupsText((saved.preference.preferredGroups || []).join(', '));
    setError('');
    setEditing(false);
  }
  async function submit(event) {
    event.preventDefault();
    if (closed) { setError('The advising deadline has passed.'); return; }
    setBusy(true); setError('');
    try {
      const body = { ...form, priorityRank: data.preference?.priorityRank ?? 1, priorityOrder: active };
      for (const key of ['preferredTimeRanges', 'avoidedTimeRanges']) body[key] = form[key].map(({ startTime, endTime }) => ({ startTime, endTime }));
      const result = await saveMySchedulingPreferences(body);
      setSubmitted(true);
      setSaved({ preference: result.preference, priorityOrder: active });
      setSavedAt(result.preference.updatedAt);
      setEditing(false);
    } catch (failure) { setError(failure.response?.data?.message || 'Could not save preferences.'); }
    finally { setBusy(false); }
  }
  if (!editing) return <section className="data-card preferences-saved">
    <p className="muted">{data.term.name} · Advising deadline: {formatDateTime(data.term.advisingDeadline)}</p>
    <div className="preferences-saved__message" role="status">
      <span className="preferences-saved__icon"><Check size={20} aria-hidden="true" /></span>
      <div><h2>Your preferences are saved</h2><p className="muted">Last saved {formatDateTime(savedAt)}.</p></div>
    </div>
    {closed && <p role="status" className="form-error">Submissions are closed for this term, so your preferences can no longer be edited.</p>}
    <div className="actions"><button type="button" className="primary" disabled={closed} onClick={() => setEditing(true)}>Edit preferences</button></div>
    <div className="info-strip" style={{ marginTop: 18 }}><p>{data.notice}</p></div>
  </section>;
  return <form onSubmit={submit} className="data-card">
    <p className="muted">{data.term.name} · Advising deadline: {formatDateTime(data.term.advisingDeadline)}</p>
    {closed && <p role="status" className="form-error">Submissions are closed for this term.</p>}
    <fieldset disabled={busy || closed}>
      <legend>Your scheduling preferences</legend>
      <div className="form-grid">
        {['preferredDays', 'avoidedDays', 'desiredDaysOff'].map(key => <fieldset key={key}><legend>{labels[key]}</legend>
          <div className="day-options">{days.map(day => <label key={day}><input type="checkbox" checked={form[key].includes(day)} onChange={() => toggle(key, day)} />{day}</label>)}</div>
        </fieldset>)}
        {['preferredTimeRanges', 'avoidedTimeRanges'].map(key => <fieldset key={key}><legend>{labels[key]}</legend>
          {form[key].map((range, index) => <div key={index} className="range-row">
            <label>From<input type="time" required value={range.startTime} onChange={event => change(key, form[key].map((item, i) => i === index ? { ...item, startTime: event.target.value } : item))} /></label>
            <label>To<input type="time" required value={range.endTime} onChange={event => change(key, form[key].map((item, i) => i === index ? { ...item, endTime: event.target.value } : item))} /></label>
            <button type="button" className="secondary" aria-label={`Remove ${labels[key]} range ${index + 1}`} onClick={() => change(key, form[key].filter((item, i) => i !== index))}>Remove</button>
          </div>)}
          <button type="button" className="secondary" style={{ marginTop: 10 }} onClick={() => change(key, [...form[key], { startTime: '08:30', endTime: '13:45' }])}>Add range</button>
        </fieldset>)}
        <label>Preferred groups (comma separated)<input value={groupsText} onChange={event => { setGroupsText(event.target.value); change('preferredGroups', event.target.value.split(',').map(item => item.trim()).filter(Boolean)); }} placeholder="G14, G15" /></label>
        <label>Optional note<textarea rows={3} maxLength={2000} value={form.optionalNote} onChange={event => change('optionalNote', event.target.value)} /></label>
      </div>
      <h3 style={{ marginTop: 20 }}>Priority order</h3>
      <p className="muted">Rank the filled categories, highest priority first. Values within a category have equal priority.</p>
      {!active.length ? <p>No preferences to rank yet.</p> : <ol className="ranking">{active.map((key, index) => <li key={key} className="ranking-item">
        <span className="ranking-arrows" role="group" aria-label={`Change the priority of ${labels[key]}`}>
          <button type="button" className="ranking-arrow" disabled={index === 0} aria-label={`Raise ${labels[key]} priority`} title="Move up" onClick={() => move(key, -1)}><ChevronUp size={16} aria-hidden="true" /></button>
          <button type="button" className="ranking-arrow" disabled={index === active.length - 1} aria-label={`Lower ${labels[key]} priority`} title="Move down" onClick={() => move(key, 1)}><ChevronDown size={16} aria-hidden="true" /></button>
        </span>
        <span className="ranking-position" aria-hidden="true">{index + 1}.</span><span className="ranking-label">{labels[key]}</span>
      </li>)}</ol>}
    </fieldset>
    <div className="actions preferences-form-actions"><button className="primary" type="submit" disabled={busy || closed}>{busy ? 'Saving…' : submitted ? 'Update preferences' : 'Submit preferences'}</button><button className="preferences-cancel" type="button" disabled={busy} onClick={cancel}>Cancel</button></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="info-strip" style={{ marginTop: 18 }}><p>{data.notice}</p></div>
  </form>;
}

export default function SchedulingPreferencesPage() {
  const resource = useAdvisingResource('/advising/me/preferences', { keepPrevious: true });
  const reload = resource.reload;
  useEffect(() => {
    const refresh = () => { if (!document.hidden) reload(); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const timer = setInterval(refresh, 30000);
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); clearInterval(timer); };
  }, [reload]);
  return <div className="advising-content">
    <div className="page-heading"><div><p className="eyebrow">ACADEMIC ADVISING</p><h1>Scheduling preferences</h1><p>Tell your advisor which days, times and groups you prefer.</p></div></div>
    <ResourceState {...resource} retry={resource.reload} />
    {resource.data && <PreferenceForm key={`${resource.data.term._id}:${resource.data.preference?.updatedAt || "empty"}`} data={resource.data} />}
  </div>;
}
