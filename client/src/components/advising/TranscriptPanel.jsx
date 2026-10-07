import { useState } from 'react';
import ResourceState from '../admin/ResourceState';
import { useAdvisingResource } from './useAdvisingResource';
import { downloadTranscript } from '../../api/advisingApi';
import './advising.css';

function AnnualTranscript({ studentId, academicYear }) {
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
  return <>
    <ResourceState {...resource} retry={resource.reload} />
    {resource.data && <>
      <div className="advising-actions"><p>{resource.data.student.fullName} · {resource.data.student.studentId || 'Student ID not recorded'} · {resource.data.academicYear}</p>
        <button type="button" className="primary" disabled={busy} onClick={download}>{busy ? 'Preparing PDF…' : 'Download PDF'}</button></div>
      {error && <p role="alert" className="form-error">{error}</p>}
      {['Winter', 'Spring', 'Summer', 'First Makeup', 'Second Makeup', 'Unclassified season'].map(season => {
        const known = ['Winter', 'Spring', 'Summer', 'First Makeup', 'Second Makeup'];
        const courses = resource.data.courses.filter(course => season === 'Unclassified season'
          ? !known.includes(course.season) : course.season === season);
        if (season === 'Unclassified season' && !courses.length) return null;
        return <section key={season} aria-label={season}>
          <h3>{season}</h3>
          {!courses.length ? <p>No results recorded.</p> : <div className="table-scroll"><table>
            <caption className="sr-only">{season} results for {academicYear}</caption>
            <thead><tr><th>Course</th><th>Name</th><th>Grade</th><th>Credit hours</th><th>Result</th></tr></thead>
            <tbody>{courses.map((course, index) => <tr key={index}><td>{course.courseCode ?? 'Not recorded'}</td><td>{course.courseName ?? 'Not recorded'}</td><td>{course.grade ?? 'Not recorded'}</td><td>{course.creditHours ?? 'Not recorded'}</td><td>{course.outcome}</td></tr>)}</tbody>
          </table></div>}
        </section>;
      })}
      <p className="muted">Stored results for the selected academic year, including makeup results where recorded.</p>
    </>}
  </>;
}

export default function TranscriptPanel({ studentId }) {
  const base = studentId ? `/advising/students/${encodeURIComponent(studentId)}` : '/advising/me';
  const resource = useAdvisingResource(`${base}/transcript-years`);
  const [selection, setSelection] = useState('');
  const years = resource.data?.years ?? [];
  const year = years.includes(selection) ? selection : years[0];
  return <section className="data-card" aria-label="Academic transcript">
    <div className="advising-actions"><h2>Academic transcript</h2><button type="button" className="secondary" disabled={resource.loading} onClick={resource.reload}>Refresh transcript</button></div>
    <ResourceState {...resource} retry={resource.reload} />
    {resource.data && <>
      {resource.data.unclassifiedRows > 0 && <p role="status">{resource.data.unclassifiedRows} stored result(s) have an invalid or missing academic year. Contact the coordinator to correct the records.</p>}
      {!years.length ? <p>No attended academic years are recorded.</p> : <>
        <label className="year-select">Attended academic year<select value={year} onChange={event => setSelection(event.target.value)}>{years.map(value => <option key={value}>{value}</option>)}</select></label>
        <AnnualTranscript key={`${studentId}:${year}:${resource.loading}`} studentId={studentId} academicYear={year} />
      </>}
    </>}
  </section>;
}
