import { formatDateTime } from '../../utils/presentation';
import RefreshButton from '../../components/layout/RefreshButton';
import { useEffect, useState } from 'react';
import ResourceState from '../../components/admin/ResourceState';
import { useAdvisingResource } from '../../components/advising/useAdvisingResource';
import { saveMySchedulingPreferences } from '../../api/advisingApi';
import '../../components/advising/advising.css';

import { useDeadline } from '../../hooks/useDeadline';

const days = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const labels = { preferredDays: 'Preferred days', avoidedDays: 'Avoided days', preferredTimeRanges: 'Preferred time ranges',
  avoidedTimeRanges: 'Avoided time ranges', preferredGroups: 'Preferred groups', desiredDaysOff: 'Desired days off', optionalNote: 'Optional note' };
function PreferenceForm({ data }) {
  const [form, setForm] = useState(() => Object.fromEntries(Object.keys(labels).map(key => [key, data.preference?.[key] ?? (key === 'optionalNote' ? '' : [])])));
  const [order, setOrder] = useState(() => data.priorityOrder || Object.keys(labels));
  const [groupsText, setGroupsText] = useState(() => (data.preference?.preferredGroups || []).join(', '));
  const [submitted, setSubmitted] = useState(Boolean(data.preference));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const closed = useDeadline(data.term.advisingDeadline, data.availability);
  const active = order.filter(key => form[key]?.length);
  // Include newly filled categories after the student's existing ranked categories.
  for (const key of Object.keys(labels)) if (form[key]?.length && !active.includes(key)) active.push(key);
  function change(key, value) { setForm(previous => ({ ...previous, [key]: value })); setSaved(''); }
  function toggle(key, day) { change(key, form[key].includes(day) ? form[key].filter(item => item !== day) : [...form[key], day]); }
  function move(key, offset) {
    const updated = [...active], index = updated.indexOf(key), destination = index + offset;
    [updated[index], updated[destination]] = [updated[destination], updated[index]];
    setOrder(updated); setSaved('');
  }
  async function submit(event) {
    event.preventDefault();
    if (closed) { setError('The advising deadline has passed.'); return; }
    setBusy(true); setError(''); setSaved('');
    try {
      const body = { ...form, priorityRank: data.preference?.priorityRank ?? 1, priorityOrder: active };
      for (const key of ['preferredTimeRanges', 'avoidedTimeRanges']) body[key] = form[key].map(({ startTime, endTime }) => ({ startTime, endTime }));
      const result = await saveMySchedulingPreferences(body);
      setSubmitted(true);
      setSaved(`Preferences saved at ${formatDateTime(result.preference.updatedAt)}.`);
    } catch (failure) { setError(failure.response?.data?.message || 'Could not save preferences.'); }
    finally { setBusy(false); }
  }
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
      {!active.length ? <p>No preferences to rank yet.</p> : <ol className="ranking">{active.map((key, index) => <li key={key}><div>
        <span>{labels[key]}</span><span>
          <button type="button" className="secondary" disabled={index === 0} aria-label={`Raise ${labels[key]} priority`} onClick={() => move(key, -1)}>Up</button>{' '}
          <button type="button" className="secondary" disabled={index === active.length - 1} aria-label={`Lower ${labels[key]} priority`} onClick={() => move(key, 1)}>Down</button>
        </span></div></li>)}</ol>}
      <div className="actions"><button className="primary" type="submit">{busy ? 'Saving…' : submitted ? 'Update preferences' : 'Submit preferences'}</button></div>
    </fieldset>
    {error && <p className="form-error" role="alert">{error}</p>}
    {saved && <p role="status">{saved}</p>}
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
    <div className="page-heading"><div><p className="eyebrow">ACADEMIC ADVISING</p><h1>Scheduling preferences</h1><p>Tell your advisor which days, times and groups you prefer.</p></div><RefreshButton label="Refresh preferences" onClick={resource.reload} disabled={resource.loading} /></div>
    <ResourceState {...resource} retry={resource.reload} />
    {resource.data && <PreferenceForm key={`${resource.data.term._id}:${resource.data.preference?.updatedAt || "empty"}`} data={resource.data} />}
  </div>;
}
