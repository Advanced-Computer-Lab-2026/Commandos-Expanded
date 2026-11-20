import DetailTabs from '../layout/DetailTabs';
import { formatDateTime } from '../../utils/presentation';
import './StudentAdvisingSummary.css';

const hours = value => value == null ? 'Not recorded' : `${value} hrs`;

export default function StudentAdvisingSummary({ student }) {
  const blocking = student.blockingStep && student.blockingStep !== 'None';
  const eligible = student.bachelorProjectEligibility;
  return <section className="advising-summary" aria-label="Student advising summary">
    <div className="advising-summary-statusbar">
      <div className="advising-summary-pills">
        <span className={`advising-summary-pill ${blocking ? 'is-blocked' : 'is-clear'}`}><span>Blocking step:</span> {student.blockingStep || 'None'}</span>
        {student.advisingReasons?.map(reason => <span className="advising-summary-pill" key={reason}>{reason}</span>)}
      </div>
      <div className="advising-summary-updated"><span>Last update</span>{student.lastUpdate ? <time dateTime={student.lastUpdate}>{formatDateTime(student.lastUpdate)}</time> : <span>Not recorded</span>}</div>
    </div>
    <DetailTabs label="Student overview" tabs={[
      { id: 'academic', label: 'Academic profile', content: <>      <section className="advising-summary-card">
        <h2>Academic Profile</h2>
        <dl className="advising-summary-profile">
          <div><dt>Faculty / Major</dt><dd>{student.faculty || '—'} · {student.major || 'Undeclared'}</dd></div>
          <div><dt>Semester / Group</dt><dd>Semester {student.currentSemester ?? '—'} · Group {student.studyGroup || '—'}</dd></div>
          <div><dt>GPA</dt><dd>{student.gpa ?? '—'}</dd></div>
          <div><dt>Courses</dt><dd>{student.completedCoursesCount ?? '—'} Completed · {student.failedCoursesCount ?? '—'} Failed</dd></div>
        </dl>
      </section></> },
      { id: 'credits', label: 'Credit allowance', content: <>      <section className="advising-summary-card">
        <h2>Credit-Hour Limits</h2>
        <dl className="advising-summary-rows">
          <div><dt title={`Standard allowance: ${hours(student.standardAllowance)}`}>Credit allowance</dt><dd>{hours(student.creditHourAllowance)}</dd></div>
          <div><dt>Max Total Limit <span className="advising-summary-qualifier">(planned)</span></dt><dd>{hours(student.plannedSemesterLoad)}</dd></div>
        </dl>
      </section></> },
      { id: 'eligibility', label: 'Project eligibility', content: <>      <section className="advising-summary-card">
        <h2>Eligibility &amp; Status</h2>
        <dl className="advising-summary-rows advising-summary-eligibility">
          <div><dt>Bachelor Project Eligible</dt><dd><span className={`advising-summary-pill ${eligible ? 'is-clear' : 'is-blocked'}`}>{eligible ? 'Yes' : 'No'}</span></dd></div>
        </dl>
      </section></> },
    ]} />
  </section>;
}
