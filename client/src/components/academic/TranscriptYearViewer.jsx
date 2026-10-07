import { useState } from 'react';
const seasons = ['Winter', 'Spring', 'Summer', 'First Makeup', 'Second Makeup'];
function ResultsTable({ courses }) {
  return <div className="table-scroll"><table><thead><tr><th>Course code</th><th>Course name</th><th>Grade</th><th>Credits</th><th>Result</th></tr></thead><tbody>{courses.map((course, index) => <tr key={course._id || index}><td>{course.courseCode}</td><td>{course.courseName || '—'}</td><td>{course.grade || '—'}</td><td>{course.creditHours ?? '—'}</td><td>{course.outcome || 'Passed'}</td></tr>)}</tbody></table></div>;
}
export default function TranscriptYearViewer({ studentId, academicHistory, onYearSelect }) {
  const results = academicHistory.transcript || academicHistory.completed || [];
  const years = [...new Set(results.map(result => result.academicYear).filter(Boolean))].sort().reverse();
  const [selection, setSelection] = useState('');
  const selectedYear = years.includes(selection) ? selection : '';
  const undated = [...(academicHistory.undatedResults || []), ...results.filter(result => !result.academicYear || !seasons.includes(result.season))];
  return <section className="data-card" style={{ padding: 24 }} aria-label="Annual academic transcript">
    <div className="page-heading"><h2>Annual academic transcript</h2><label>Academic year<select aria-label="Academic year" value={selectedYear} disabled={!years.length} onChange={event => { setSelection(event.target.value); onYearSelect?.(event.target.value); }}><option value="">{years.length ? 'Select an academic year' : 'No dated records available'}</option>{years.map(year => <option key={year} value={year}>{year}</option>)}</select></label></div>
    <p>Student ID: {studentId}</p>
    {selectedYear && seasons.map(season => {
      const courses = results.filter(result => result.academicYear === selectedYear && result.season === season);
      return <section key={season} aria-label={season} style={{ marginTop: 24 }}><h3>{season}</h3>{courses.length ? <ResultsTable courses={courses} /> : <p>No results recorded{selectedYear ? ` for ${selectedYear}` : ''}.</p>}</section>;
    })}
    {undated.length > 0 && <section style={{ marginTop: 24 }}><h3>Results without an academic year or season</h3><p>These records cannot be assigned to a yearly transcript until their academic year and season are recorded.</p><ResultsTable courses={undated} /></section>}
  </section>;
}
