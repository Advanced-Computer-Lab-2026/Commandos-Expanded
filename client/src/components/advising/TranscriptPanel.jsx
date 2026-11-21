import TableDetailRow from '../layout/TableDetailRow';
import { useWorkspaceRefresh } from '../layout/useWorkspaceRefresh';
import PortalSelect from '../common/PortalSelect';
import { useState } from 'react';
import ResourceState from '../admin/ResourceState';
import { useAdvisingResource } from './useAdvisingResource';
import { downloadTranscript } from '../../api/advisingApi';
import './advising.css';
import StudentRecordSections from '../coordinator/StudentRecordSections';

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
      <StudentRecordSections label="Transcript semesters" sections={resource.data.groups.map(group => ({ id: group.season, label: group.season, content:
        <section aria-label={group.season} className="transcript-season">
        {group.courses.length === 0 ? <p>No results recorded for this season.</p> : <div className="table-scroll"><table><caption className="sr-only">{group.season} results for {academicYear}</caption>
          <thead><tr><th>Course</th><th>Name</th><th>Grade</th><th>Credit hours</th><th>Result</th></tr></thead>
          <tbody>{group.courses.map((course, index) => <TableDetailRow key={index}><td>{course.courseCode ?? 'Not recorded'}</td><td>{course.courseName ?? 'Not recorded'}</td><td>{course.grade ?? 'Not recorded'}</td><td>{course.creditHours ?? 'Not recorded'}</td><td>{course.outcome ?? 'Not recorded'}</td></TableDetailRow>)}</tbody>
        </table></div>}
      </section> }))} />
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
    <div className="advising-actions"><h2>Academic transcript</h2></div>
    <ResourceState {...resource} retry={resource.reload} />
    {resource.data && <>
      {resource.data.unclassifiedRows > 0 && <p role="status">{resource.data.unclassifiedRows} stored result(s) have an invalid or missing academic year. Contact the coordinator to correct the records.</p>}
      {!years.length ? <p>No attended academic years are recorded.</p> : <>
        <label className="year-select">Attended academic year<PortalSelect label="Attended academic year" value={year} onChange={event => setSelection(event.target.value)}>{years.map(value => <option key={value}>{value}</option>)}</PortalSelect></label>
        <AnnualTranscript key={`${studentId}:${year}:${resource.loading}`} studentId={studentId} academicYear={year} />
      </>}
    </>}
  </section>;
}
