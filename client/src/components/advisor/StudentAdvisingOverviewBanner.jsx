import StatusBadge from '../layout/StatusBadge';
export default function StudentAdvisingOverviewBanner({ data }) {
  if (!data) return null;
  return <section className="academic-workflow-summary" aria-label="Current advising status">
    <div className="portal-section-heading"><h2>Advising status</h2><StatusBadge>{data.academicStanding || 'Standing not recorded'}</StatusBadge></div>
    <dl className="academic-workflow-facts">{Object.entries({
      Workflow: data.workflowStatus, 'Blocking step': data.blockingStep,
      'Calculated allowance': data.calculatedAllowance == null ? 'Not recorded' : `${data.calculatedAllowance} hours`,
      'Standard allowance': data.standardAllowance == null ? 'Not recorded' : `${data.standardAllowance} hours`,
      'Assumed ordinary-course hours': data.plannedOrdinaryHours == null ? 'Not set' : `${data.plannedOrdinaryHours} hours`,
      'Assumed total hours': data.plannedSemesterLoad == null ? 'Not set' : `${data.plannedSemesterLoad} hours`,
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
