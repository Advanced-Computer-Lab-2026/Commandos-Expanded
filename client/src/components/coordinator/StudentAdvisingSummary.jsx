import { formatDateTime } from '../../utils/presentation';
import StatusBadge from '../layout/StatusBadge';

const hours = value => value == null ? 'Not recorded' : `${value} hrs`;

export default function StudentAdvisingSummary({ student }) {
  const blocking = student.blockingStep && student.blockingStep !== 'None';
  const allowances = [
    ['Effective allowance', student.creditHourAllowance],
    ['Standard allowance', student.standardAllowance],
    ['Planned total limit', student.plannedSemesterLoad],
  ].reduce((groups, [label, value]) => {
    const existing = groups.find(group => group.value === value);
    if (existing) existing.labels.push(label);
    else groups.push({ value, labels: [label] });
    return groups;
  }, []);
  return <section className="student-record-overview" aria-label="Student overview">
    <div className="student-record-columns">
      <section>
        <h2>Academic record</h2>
        <dl className="student-record-facts">
          <div><dt>Faculty / major</dt><dd>{student.faculty || 'Not recorded'} / {student.major || 'Undeclared'}</dd></div>
          <div><dt>Semester / group</dt><dd>Semester {student.currentSemester ?? '—'} / Group {student.studyGroup || '—'}</dd></div>
          <div><dt>GPA</dt><dd>{student.gpa ?? 'Not recorded'}</dd></div>
          <div><dt>Courses</dt><dd>{student.completedCoursesCount ?? '—'} completed / {student.failedCoursesCount ?? '—'} failed</dd></div>
        </dl>
      </section>
      <section>
        <h2>Credits & eligibility</h2>
        <dl className="student-record-facts">
          {allowances.map(group => <div key={group.labels[0]}><dt title={group.labels.join(' / ')}>{group.labels[0]}</dt><dd>{hours(group.value)}</dd></div>)}
          <div><dt>Bachelor project</dt><dd><StatusBadge tone={student.bachelorProjectEligibility ? 'success' : 'warning'}>{student.bachelorProjectEligibility ? 'Bachelor Project Eligible' : 'Not eligible'}</StatusBadge></dd></div>
        </dl>
      </section>
    </div>
    <dl className="student-record-context">
      <div><dt>Blocking step</dt><dd><StatusBadge tone={blocking ? 'warning' : 'success'}>{student.blockingStep || 'None'}</StatusBadge></dd></div>
      <div><dt>Advising reasons</dt><dd className="advising-reason-badges">{student.advisingReasons?.length ? student.advisingReasons.map(reason => <StatusBadge key={reason}>{reason}</StatusBadge>) : 'None recorded'}</dd></div>
      <div><dt>Last updated</dt><dd>{student.lastUpdate ? <time dateTime={student.lastUpdate}>{formatDateTime(student.lastUpdate)}</time> : 'Not recorded'}</dd></div>
    </dl>
  </section>;
}
