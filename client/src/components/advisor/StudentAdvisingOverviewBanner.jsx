export default function StudentAdvisingOverviewBanner({ data }) {
  if (!data) return null;
  const { bachelorProjectEligible, bachelorProjectAssessment } = data;
  const bachelorEligibility = bachelorProjectEligible == null ? 'Unavailable' : bachelorProjectEligible ? 'Yes' : 'No';
  return <section className="academic-workflow-summary advisor-advising-status" aria-label="Current advising status">
    <div className="portal-section-heading"><h2>Advising status</h2></div>
    <dl className="academic-workflow-facts">{Object.entries({
      Workflow: data.workflowStatus, 'Blocking step': data.blockingStep,
      'Calculated allowance': data.calculatedAllowance == null ? 'Not recorded' : `${data.calculatedAllowance} hours`,
      'Standard allowance': data.standardAllowance == null ? 'Not recorded' : `${data.standardAllowance} hours`,
      'Assumed ordinary-course hours': data.plannedOrdinaryHours == null ? 'Not set' : `${data.plannedOrdinaryHours} hours`,
      'Assumed total hours': data.plannedSemesterLoad == null ? 'Not set' : `${data.plannedSemesterLoad} hours`,
      'Advising Reason': data.advisingReasons?.length ? data.advisingReasons.join(', ') : 'None recorded',
    }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Not recorded'}</dd></div>)}
      <div>
        <dt>Bachelor Project eligible</dt>
        <dd>
          {bachelorEligibility}
          {bachelorProjectAssessment?.reason && <p>{bachelorProjectAssessment.reason}</p>}
        </dd>
      </div>
    </dl>
  </section>;
}
