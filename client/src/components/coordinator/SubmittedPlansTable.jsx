import { Table, TableHead, TableRow, TableCell } from '../../components/common/Table';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/common/Card';
import { Spinner } from '../../components/common/Spinner';
import { useResource } from '../../components/admin/adminHooks';
import { getSubmittedPlans } from '../../api/gradPlanGovernanceApi';

/**
 * Table component showing submitted graduation plans
 * Used by Coordinator review page (Req 110)
 * Displays student, advisor, status, submission date, and terms
 */
const SubmittedPlansTable = () => {
  const loadPlans = () => getSubmittedPlans().then((res) => res.plans);

  const [resource, loadingError] = useResource(loadPlans, {});
  const plans = resource?.data?.items || resource?.plans || [];
  const loading = resource?.loading || false;
  const error = loadingError?.message || null;

  if (loading) {
    return <div className="table-loading"><Spinner size="md" /> Loading...</div>;
  }

  if (loadingError) {
    return <div style={{ padding: '20px', textAlign: 'center' }}>Error loading plans: {error}</div>;
  }

  const noPlans = !plans || plans.length === 0;

  if (noPlans) {
    return <div style={{ padding: '20px', textAlign: 'center' }}>No submitted plans found</div>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Submitted Graduation Plans</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHead>
            <TableRow>
              <th scope="col">Student</th>
              <th scope="col">Advisor</th>
              <th scope="col">Status</th>
              <th scope="col">Terms</th>
              <th scope="col">Submitted</th>
            </TableRow>
          </TableHead>
          <tbody>
            {plans.map((plan) => (
              <TableRow key={plan._id}>
                <TableCell>{plan.student?.fullName || 'Unknown'}</TableCell>
                <TableCell>{plan.advisor?.fullName || 'Unknown'}</TableCell>
                <TableCell>
                  <span className="status-badge">{plan.status}</span>
                </TableCell>
                <TableCell>
                  {plan.termsPlan?.length > 0 ? plan.termsPlan.length + ' terms' : 'No terms'}
                </TableCell>
                <TableCell>
                  {plan.submittedAt ? new Date(plan.submittedAt).toLocaleDateString() : 'Not submitted'}
                </TableCell>
              </TableRow>
            ))}
          </tbody>
        </Table>
      </CardContent>
    </Card>
  );
};

export default SubmittedPlansTable;
