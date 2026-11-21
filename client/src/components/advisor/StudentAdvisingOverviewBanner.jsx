import StatusBadge from '../layout/StatusBadge';
import { Info } from 'lucide-react';
export default function StudentAdvisingOverviewBanner({ data }) {
  if (!data) return null;
  const facts = [
    ['Credit-hour allowance', data.calculatedAllowance], ['Standard allowance', data.standardAllowance],
    ['Ordinary-course hours', data.plannedOrdinaryHours], ['Planned total hours', data.plannedSemesterLoad],
  ].reduce((groups, [label, value]) => {
    const group = value == null ? null : groups.find(item => item.value === value);
    if (group) group.labels.push(label);
    else groups.push({ labels: [label], value });
    return groups;
  }, []);
  return <section className="academic-workflow-summary" aria-label="Current advising status">
    <div className="portal-section-heading"><h2>Advising status</h2><StatusBadge>{data.academicStanding || 'Standing not recorded'}</StatusBadge></div>
    <dl className="academic-workflow-facts">{Object.entries({
      Workflow: <StatusBadge>{data.workflowStatus}</StatusBadge>,
      'Blocking step': <StatusBadge tone={data.blockingStep && data.blockingStep !== 'None' ? 'danger' : 'neutral'}>{data.blockingStep || 'None'}</StatusBadge>,
    }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    {facts.map(group => <div key={group.labels[0]}><dt title={group.labels.join(' / ')}>{group.labels[0]}{group.labels.length > 1 && <span className="academic-rule-help" title={group.labels.slice(1).join(' / ')} tabIndex={0}> <Info size={14} aria-label={`Also ${group.labels.slice(1).join(' and ')}`} /></span>}</dt><dd>{group.value == null ? 'Not recorded' : `${group.value} hours`}</dd></div>)}
    <div><dt className="academic-rule">Bachelor project <span tabIndex={0} className="academic-rule-help" title="Declared CS or DMET major; all English courses including RPW completed; semesters 1–6 completed, except one or two failed courses. Missing or unattended courses do not qualify."><Info size={15} aria-label="Bachelor-project eligibility rules" /></span></dt><dd><StatusBadge tone={data.bachelorProjectEligible ? 'success' : 'neutral'}>{data.bachelorProjectEligible ? 'Bachelor Project Eligible' : 'Not eligible'}</StatusBadge></dd></div>
    </dl>
    {!!data.advisingReasons?.length && <div className="advising-reason-badges" aria-label="Advising reasons">{data.advisingReasons.map(reason => <StatusBadge key={reason}>{reason}</StatusBadge>)}</div>}
  </section>;
}
