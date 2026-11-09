import React from 'react';
import { ArrowUpRight, ClipboardList } from 'lucide-react';

const statusClass = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(undefined, {
    day: 'numeric', month: 'short', year: 'numeric',
  }).format(date);
}

const ExtraHoursRequestsTable = ({ requests, onSelectRequest }) => {
  if (!requests?.length) {
    return (
      <div className="eh-empty-state">
        <span className="eh-empty-icon"><ClipboardList size={23} /></span>
        <h2>No requests to review</h2>
        <p>New extra-hours applications will appear here when an Advisor submits them.</p>
      </div>
    );
  }

  return (
    <div className="eh-table-scroll">
      <table className="eh-requests-table">
        <thead>
          <tr>
            <th>Student</th>
            <th>Requesting Advisor</th>
            <th>Requested</th>
            <th>Total cost</th>
            <th>Decision</th>
            <th>Settlement</th>
            <th>Submitted</th>
            <th><span className="eh-sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {requests.map(request => {
            const pending = request.coordinatorDecision === 'Pending';
            return (
              <tr key={request._id}>
                <td>
                  <span className="eh-primary-cell">{request.student?.fullName || 'Unknown student'}</span>
                  {request.student?.studentId && <span className="eh-secondary-cell">{request.student.studentId}</span>}
                </td>
                <td>{request.advisor?.fullName || 'Unknown Advisor'}</td>
                <td><strong>{request.totalRequestedHours ?? 0}h</strong></td>
                <td>{Number(request.totalCost || 0).toLocaleString()} EGP</td>
                <td><span className={`eh-status eh-decision-${statusClass(request.coordinatorDecision)}`}>{request.coordinatorDecision || 'Unknown'}</span></td>
                <td><span className={`eh-status eh-settlement-${statusClass(request.settlementStatus)}`}>{request.settlementStatus || 'Unknown'}</span></td>
                <td className="eh-date-cell">{formatDate(request.createdAt)}</td>
                <td className="eh-action-cell">
                  <button type="button" className={pending ? 'eh-action-btn eh-action-primary' : 'eh-action-btn'} onClick={() => onSelectRequest(request)}>
                    {pending ? 'Review' : 'Details'} <ArrowUpRight size={15} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default ExtraHoursRequestsTable;
