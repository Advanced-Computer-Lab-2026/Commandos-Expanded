import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import StatusBadge from '../layout/StatusBadge';
import { formatDateTime } from '../../utils/presentation';
import './studentInformation.css';

const hours = value => value == null ? 'Not recorded' : `${value} hrs`;

export default function StudentInformation({ student, profilePath, state }) {
  const sections = [
    ['Personal & Account', [
      ['GUC email', student.email || '—'],
      ['Student type', student.studentType || '—'],
      ['Account status', <StatusBadge key="account">{student.accountStatus || 'Not recorded'}</StatusBadge>],
    ]],
    ['Academic Information', [
      ['Faculty', student.faculty || '—'], ['Major', student.major || 'Undeclared'],
      ['Current semester', student.currentSemester ?? '—'], ['Group', student.studyGroup || '—'],
      ['GPA (German scale)', student.gpa ?? '—'],
      ['Courses', `${student.completedCoursesCount ?? '—'} completed · ${student.failedCoursesCount ?? '—'} failed`],
    ]],
    ['Advising & Workflow', [
      ['Assigned advisor', student.assignedAdvisor?.fullName || 'Unassigned'],
      ['Advisor email', student.assignedAdvisor?.email || '—'],
      ['Academic standing', student.academicStanding || 'Not recorded'],
      ['Advising reasons', student.advisingReasons?.length ? student.advisingReasons.join(', ') : 'None recorded'],
      ['Workflow status', <StatusBadge key="workflow">{student.workflowStatus || 'Not assigned'}</StatusBadge>],
      ['Blocking step', student.blockingStep || 'None'],
    ]],
    ['Credit Hours & Eligibility', [
      ['Standard allowance', hours(student.standardAllowance)],
      ['Effective allowance', hours(student.creditHourAllowance)],
      ['Planned maximum load', hours(student.plannedSemesterLoad)],
      ['Bachelor Project eligible', student.bachelorProjectEligibility == null ? 'Not recorded' : student.bachelorProjectEligibility ? 'Yes' : 'No'],
    ]],
  ];

  return <div className="student-details student-record-page student-information-page">
    <div className="student-record-actions">
      <Link className="secondary student-record-back" to={profilePath} state={state}>
        <ArrowLeft size={16} aria-hidden="true" />Back to {student.fullName}
      </Link>
    </div>
    <header className="student-information-heading">
      <h1>{student.fullName}</h1>
      <p>Student information · ID {student.studentId || '—'}</p>
    </header>
    {sections.map(([title, fields]) => <section className="student-information-section" key={title} aria-label={title}>
      <h2>{title}</h2>
      <dl>{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </section>)}
    <footer className="student-information-updated">Last updated: {student.lastUpdate ? <time dateTime={student.lastUpdate}>{formatDateTime(student.lastUpdate)}</time> : 'Not recorded'}</footer>
  </div>;
}
