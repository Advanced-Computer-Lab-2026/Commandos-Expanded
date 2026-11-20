import { Link } from 'react-router-dom';
import { useResource } from '../admin/adminHooks';
import { listGraduationDrafts } from '../../api/graduationPlanApi';
import { getMySubmittedPlans } from '../../api/gradPlanGovernanceApi';
import SubmittedGraduationPlans from './SubmittedGraduationPlans';
import DetailTabs from '../layout/DetailTabs';
import ResourceState from '../admin/ResourceState';

const loadDrafts = (_query, signal) => listGraduationDrafts(signal);
const loadSubmitted = (_query, signal) => getMySubmittedPlans(signal);
const belongsTo = (plan, id) => String(plan.student?._id || plan.student?.id || plan.student) === String(id);

export default function StudentPlansTab({ studentId }) {
  const drafts = useResource(loadDrafts);
  const submitted = useResource(loadSubmitted);
  const plans = (drafts.data?.plans || []).filter(plan => belongsTo(plan, studentId));
  const scopedSubmitted = { ...submitted, data: submitted.data ? { ...submitted.data, plans: submitted.data.plans.filter(plan => belongsTo(plan, studentId)) } : null };
  return <DetailTabs label="Student graduation plans" tabs={[
    { id: 'drafts', label: 'Private drafts', content: <>
      <div className="portal-page-actions"><Link className="primary" to={`/advisor/graduation-plans/drafts?student=${studentId}`}>Create graduation plan</Link></div>
      <ResourceState {...drafts} retry={drafts.reload} />
      {drafts.data && <div className="table-scroll"><table><thead><tr><th>Plan</th><th>Courses</th><th>Action</th></tr></thead><tbody>
        {plans.map(plan => <tr key={plan._id}><td>Private draft</td><td>{plan.termsPlan.reduce((sum, term) => sum + term.courses.length, 0)}</td><td><Link className="secondary" to={`/advisor/graduation-plans/drafts?draft=${plan._id}`}>Edit plan</Link></td></tr>)}
        {!plans.length && <tr><td colSpan={3}>No private graduation plans for this student.</td></tr>}
      </tbody></table></div>}
    </> },
    { id: 'submitted', label: 'Submitted plans', content: <SubmittedGraduationPlans resource={scopedSubmitted} /> },
  ]} />;
}
