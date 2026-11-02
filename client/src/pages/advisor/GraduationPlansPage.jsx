import { useState, useEffect } from 'react';
import { useResource } from '../../components/admin/adminHooks';
import client from '../../api/axiosClient';
import { useAuth } from '../../context/authSession';
import { Table, TableRow, TableCell, TableHead } from '../../components/common/Table';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/common/Card';
import { Spinner } from '../../components/common/Spinner';

const loadMySubmittedPlans = (signal) =>
  client.get('/graduation-plans/my-submitted', { signal }).then((res) => res.data);

export default function AdvisorGraduationPlansPage() {
  const { user } = useAuth();
  const [resource] = useResource(loadMySubmittedPlans, {});
  const plans = resource.data?.plans || [];
  const loading = resource.loading;

  if (loading) {
    return <div><Spinner size="md" /> Loading...</div>;
  }

  const noPlans = !plans || plans.length === 0;

  if (noPlans) {
    return <div style={{ padding: '20px', textAlign: 'center' }}>No submitted plans found</div>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>My Submitted Graduation Plans</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHead>
            <TableCell>Student</TableCell>
            <TableCell>Plan Status</TableCell>
            <TableCell>Terms</TableCell>
            <TableCell>Submitted</TableCell>
          </TableHead>
          {plans.map((plan) => (
            <Table key={plan._id} rowRole="plan">
              <TableRow>
                <TableCell>{plan.student?.fullName || 'Unknown'}</TableCell>
                <TableCell><span className="status-badge">{plan.status}</span></TableCell>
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