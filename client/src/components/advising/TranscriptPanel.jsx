import PortalState from '../layout/PortalState';
import { useWorkspaceRefresh } from '../layout/useWorkspaceRefresh';
import PortalSelect from '../common/PortalSelect';
import { useState } from 'react';
import ResourceState from '../admin/ResourceState';
import { useAdvisingResource } from './useAdvisingResource';
import { downloadTranscript } from '../../api/advisingApi';
import './advising.css';

function AnnualTranscript({ studentId, academicYear, yearSelector }) {
  const base = studentId ? `/advising/students/${encodeURIComponent(studentId)}` : '/advising/me';
  const resource = useAdvisingResource(`${base}/transcript?year=${encodeURIComponent(academicYear)}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function download() {
    setBusy(true); setError('');
    try { await downloadTranscript(studentId, resource.data.academicYear); }
    catch (failure) { setError(failure.response?.data?.message || 'Could not download transcript.'); }
    finally { setBusy(false); }
  }
  const button = resource.data && <button type="button" className="primary" disabled={busy} onClick={download}>{busy ? 'Preparing PDF…' : 'Download PDF'}</button>;
  return <>
      <header className="transcript-card-header"><div>
        <h2>{resource.data?.student.fullName || 'Academic transcript'}</h2>
        {resource.data && <p>Student ID {resource.data.student.studentId || 'Not recorded'} - {resource.data.academicYear}</p>}
      </div>{button}</header>
      {yearSelector}
    <ResourceState {...resource} retry={resource.reload} />
    {resource.data && <>
      {error && <p role="alert" className="form-error">{error}</p>}
      {resource.data.groups.map(group => <section key={group.season} aria-label={group.season} style={{ marginTop: 24 }}>
        <h3>{group.season}</h3>
        {group.courses.length === 0 ? <PortalState compact title="No results recorded for this season" /> : <div className="table-scroll"><table><caption className="sr-only">{group.season} results for {academicYear}</caption>
          <thead><tr><th>Course</th><th>Name</th><th>Grade</th><th>Credit hours</th><th>Result</th></tr></thead>
          <tbody>{group.courses.map((course, index) => <tr key={index}><td>{course.courseCode ?? 'Not recorded'}</td><td>{course.courseName ?? 'Not recorded'}</td><td>{course.grade ?? 'Not recorded'}</td><td>{course.creditHours ?? 'Not recorded'}</td><td>{course.outcome ?? 'Not recorded'}</td></tr>)}</tbody>
        </table></div>}
      </section>)}
    </>}
  </>;
}

export default function TranscriptPanel({ studentId }) {
  const base = studentId ? `/advising/students/${encodeURIComponent(studentId)}` : '/advising/me';
  const resource = useAdvisingResource(`${base}/transcript-years`);
  useWorkspaceRefresh(resource.reload);
  const [selection, setSelection] = useState('');
  const years = resource.data?.years ?? [];
  const year = years.includes(selection) ? selection : years[0];
  return <section id="academic-transcript" className="data-card" aria-label="Academic transcript">
    <h2 className="sr-only">Academic transcript</h2>
    <ResourceState {...resource} retry={resource.reload} />
    {resource.data && <>
      {resource.data.unclassifiedRows > 0 && <PortalState tone="info" compact title="Some results are missing an academic year" description={`${resource.data.unclassifiedRows} result(s) have a missing or invalid academic year. Contact the coordinator to correct the records.`} />}
      {!years.length ? <PortalState compact title="No academic years recorded" /> : <>
        <AnnualTranscript key={`${studentId}:${year}:${resource.loading}`} studentId={studentId} academicYear={year} yearSelector={
          <label className="year-select">Attended academic year<PortalSelect label="Attended academic year" value={year} onChange={event => setSelection(event.target.value)}>{years.map(value => <option key={value}>{value}</option>)}</PortalSelect></label>
        } />
      </>}
    </>}
  </section>;
}
