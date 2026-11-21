import StatusBadge from '../layout/StatusBadge';
const hours = value => value == null ? 'Not recorded' : `${value} hours`;

export function StudentCreditAllowance({ data, student }) {
  return <section className="student-credit-allowance" aria-label="Credit-hour allowance">
    <h2>Credit-hour allowance</h2>
    <dl className="academic-workflow-facts">{Object.entries({
      'Recorded allowance': hours(student.creditHourAllowance),
      'Calculated allowance': hours(data?.calculatedAllowance),
      'Standard allowance': hours(data?.standardAllowance ?? student.standardAllowance),
      'Assumed ordinary-course hours': data?.plannedOrdinaryHours == null ? 'Not set' : hours(data.plannedOrdinaryHours),
      'Assumed total hours': data?.plannedSemesterLoad == null ? 'Not set' : hours(data.plannedSemesterLoad),
    }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  </section>;
}

export default function StudentAdvisingOverviewBanner({ data, showCreditHours = true }) {
  if (!data) return null;
  return <section className="academic-workflow-summary" aria-label="Current advising status">
    <div className="portal-section-heading"><h2>Advising status</h2><StatusBadge>{data.academicStanding || 'Standing not recorded'}</StatusBadge></div>
    <dl className="academic-workflow-facts">{Object.entries({
      Workflow: data.workflowStatus, 'Blocking step': data.blockingStep,
      ...(showCreditHours ? {
        'Calculated allowance': hours(data.calculatedAllowance),
        'Standard allowance': hours(data.standardAllowance),
        'Assumed ordinary-course hours': data.plannedOrdinaryHours == null ? 'Not set' : hours(data.plannedOrdinaryHours),
        'Assumed total hours': data.plannedSemesterLoad == null ? 'Not set' : hours(data.plannedSemesterLoad),
      } : {}),
      'Bachelor project eligible': data.bachelorProjectEligible ? 'Yes' : 'No',
    }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Not recorded'}</dd></div>)}</dl>
    {!!data.advisingReasons?.length && <p><strong>Advising reasons:</strong> {data.advisingReasons.join(', ')}</p>}
    <details className="academic-eligibility-details"><summary>Bachelor-project eligibility details</summary>
      <ul>
        <li>The student must have a declared CS or DMET major.</li>
        <li>All English courses, including RPW, must be completed.</li>
        <li>All courses from semesters 1–6 must be completed. An exception allows one or two outstanding failed courses; missing or unattended courses do not qualify for this exception.</li>
      </ul>
    </details>
  </section>;
}
