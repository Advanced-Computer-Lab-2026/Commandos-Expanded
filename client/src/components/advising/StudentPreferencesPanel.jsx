import { formatDateTime } from '../../utils/presentation';
import RefreshButton from '../layout/RefreshButton';
import ResourceState from '../admin/ResourceState';
import { useAdvisingResource } from './useAdvisingResource';
import './advising.css';

const labels = { preferredDays: 'Preferred days', avoidedDays: 'Avoided days', preferredTimeRanges: 'Preferred times',
  avoidedTimeRanges: 'Avoided times', preferredGroups: 'Preferred groups', desiredDaysOff: 'Desired days off', optionalNote: 'Note' };
function display(value) {
  if (!Array.isArray(value)) return value;
  return value.map(item => typeof item === 'string' ? item : `${item.startTime} – ${item.endTime}`).join(', ');
}
export default function StudentPreferencesPanel({ studentId, termId }) {
  const path = `/advising/students/${encodeURIComponent(studentId)}/preferences${termId ? `?termId=${encodeURIComponent(termId)}` : ''}`;
  const resource = useAdvisingResource(path);
  const data = resource.data;
  const preference = data?.preference;
  const orderedKeys = data?.priorityOrder || Object.keys(labels).filter(key => preference?.[key]?.length);
  return <section className="advising-content" aria-label="Submitted scheduling preferences">
    <div className="data-card">
      <div className="advising-actions"><h2 className="section-title">Scheduling preferences</h2><RefreshButton label="Refresh preferences" disabled={resource.loading} onClick={resource.reload} /></div>
      <ResourceState {...resource} retry={resource.reload} />
      {data && <>
        <p className="muted">{data.term.name}</p>
        {!preference ? <p>No preferences submitted. A schedule can still be created.</p> : <>
          <p className="muted">Last updated: {formatDateTime(preference.updatedAt)}</p>
          {data.priorityOrderAvailable ? <p className="muted">Listed in the student’s priority order.</p>
            : <p className="muted">Legacy priority rank: {preference.priorityRank ?? 'Not set'}. Category order was not recorded.</p>}
          {orderedKeys.length ? <ol>{orderedKeys.map(key => <li key={key}><dl className="preference-list"><div><dt>{labels[key]}</dt><dd>{display(preference[key])}</dd></div></dl></li>)}</ol>
            : <p>No specific preferences entered.</p>}
        </>}
        <div className="info-strip"><p>{data.notice}</p></div>
      </>}
    </div>
  </section>;
}
