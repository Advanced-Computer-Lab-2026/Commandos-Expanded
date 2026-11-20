import StatusBadge from '../layout/StatusBadge';
export default function StudentAdvisingOverviewBanner({ data }) {
  if (!data) return null;
  return <section className="academic-workflow-summary" aria-label="Current advising status">
    <div className="portal-section-heading"><h2>Advising status</h2><StatusBadge>{data.academicStanding || 'Standing not recorded'}</StatusBadge></div>
    <dl className="academic-workflow-facts">{Object.entries({
      Workflow: data.workflowStatus, 'Blocking step': data.blockingStep,
      'Credit allowance': data.calculatedAllowance == null ? 'Not recorded' : `${data.calculatedAllowance} hours`,
      'Assumed ordinary-course hours': data.plannedOrdinaryHours == null ? 'Not set' : `${data.plannedOrdinaryHours} hours`,
      'Assumed total hours': data.plannedSemesterLoad == null ? 'Not set' : `${data.plannedSemesterLoad} hours`,
      'Bachelor project eligible': data.bachelorProjectEligible ? 'Yes' : 'No',
    }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{label === 'Blocking step' ? <StatusBadge tone={data.blockingStep && data.blockingStep !== 'None' ? 'blocking' : 'neutral'}>{value || 'None'}</StatusBadge> : label === 'Bachelor project eligible' ? <StatusBadge tone={data.bachelorProjectEligible ? 'eligible' : 'neutral'}>{value}</StatusBadge> : value || 'Not recorded'}</dd></div>)}</dl>
    {!!data.advisingReasons?.length && <div className="record-reason-tags" aria-label="Advising reasons">{data.advisingReasons.map(reason => <span className="badge" key={reason}>{reason}</span>)}</div>}
    <details className="academic-eligibility-details"><summary title="Declared CS/DMET major; English including RPW complete; semesters 1?6 complete, with up to two failed-course exceptions. Missing or unattended courses do not qualify.">Bachelor-project rules</summary>
      <ul>
        <li>The student must have a declared CS or DMET major.</li>
        <li>All English courses, including RPW, must be completed.</li>
        <li>All courses from semesters 1–6 must be completed. An exception allows one or two outstanding failed courses; missing or unattended courses do not qualify for this exception.</li>
      </ul>
    </details>
  </section>;
}
