import { useState, useEffect } from 'react';
import { useResource } from '../../components/admin/adminHooks';
import client from '../../api/axiosClient';
import { useAuth } from '../../context/authSession';
import { Table, TableRow, TableCell, TableHead } from '../../components/common/Table';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/common/Card';
import { Spinner } from '../../components/common/Spinner';

const loadSubmittedPlans = (signal) =>
  client.get('/graduation-plans/submitted', { signal }).then(response => response.data);

export default function GradPlanReviewListPage() {
  const { user } = useAuth();
  const [resource, loadingError] = useResource(loadSubmittedPlans, {});
  const plans = resource?.data?.items || [];
  const loading = resource?.loading || false;
  const error = loadingError?.message || null;

  if (loading) {
    return <div><Spinner size="md" /> Loading...</div>;
  }

  if (loadingError) {
    return <div style={{ padding: '20px', textAlign: 'center' }}>Error loading plans: {error}</div>;
  }

  const noPlans = !plans || plans.length === 0;

  if (noPlans) {
    return <div>No submitted plans found</div>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Submitted Graduation Plans Review</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHead>
            <TableCell>Student</TableCell>
            <TableCell>Advisor</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Terms</TableCell>
            <TableCell>Submitted</TableCell>
          </TableHead>
          {plans.map((plan) => (
            <Table key={plan._id} rowRole="plan">
              <TableRow>
                <TableCell>{plan.student?.fullName || 'Unknown'}</TableCell>
                <TableCell>{plan.advisor?.fullName || 'Unknown'}</TableCell>
                <TableCell>
                  <span className="status-badge">{plan.status}</span>
                </TableCell>
                <TableCell>{plan.termsPlan?.length > 0 ? plan.termsPlan.length + ' terms' : 'No terms'}</TableCell>
                <TableCell>{plan.submittedAt ? new Date(plan.submittedAt).toLocaleDateString() : 'Not submitted'}</TableCell>
              </TableRow>
            </Table>
          ))}
        </Table>
      </CardContent>
    </Card>
  );
}