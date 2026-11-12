import StatusBadge from '../layout/StatusBadge';
export default function StudentAdvisingOverviewBanner({ data }) {
  if (!data) return null;
  return <section className="academic-workflow-summary" aria-label="Current advising status">
    <div className="portal-section-heading"><h2>Advising status</h2><StatusBadge>{data.academicStanding || 'Standing not recorded'}</StatusBadge></div>
    <dl className="academic-workflow-facts">{Object.entries({
      Workflow: data.workflowStatus, 'Blocking step': data.blockingStep,
      'Calculated allowance': data.calculatedAllowance == null ? 'Not recorded' : `${data.calculatedAllowance} hours`,
      'Bachelor project eligible': data.bachelorProjectEligible ? 'Yes' : 'No',
    }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Not recorded'}</dd></div>)}</dl>
    {!!data.advisingReasons?.length && <p><strong>Advising reasons:</strong> {data.advisingReasons.join(', ')}</p>}
    {data.bachelorProjectAssessment?.reason && <details className="academic-eligibility-details"><summary>Bachelor-project eligibility details</summary><p>{data.bachelorProjectAssessment.reason}</p></details>}
  </section>;
}
