import { ArrowUpRight } from 'lucide-react';
import PortalState from '../layout/PortalState';

const statusClass = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(undefined, {
    day: 'numeric', month: 'short', year: 'numeric',
  }).format(date);
}

const ExtraHoursRequestsTable = ({ requests, onSelectRequest, filtered = false, onClearFilters }) => {
  if (!requests?.length) {
    return (
      <PortalState tone={filtered ? 'filtered' : 'empty'} title={filtered ? 'No matching extra-hours requests' : 'No extra-hours requests yet'} description={filtered ? 'No requests match the current student ID and filters. Clear them to see all requests.' : 'Applications will appear here when an advisor submits an extra-hours request.'} actionLabel={filtered ? 'Clear search and filters' : undefined} onAction={filtered ? onClearFilters : undefined} />
    );
  }

  return (
    <div className="eh-table-scroll">
      <table className="eh-requests-table">
        <thead>
          <tr>
            <th>Student</th>
            <th>Request</th>
            <th>Advisor</th>
            <th>Decision & settlement</th>
            <th><span className="eh-sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {requests.map(request => {
            const pending = request.coordinatorDecision === 'Pending';
            return (
              <tr key={request._id}>
                <td data-label="Student">
                  <span className="eh-primary-cell">{request.student?.fullName || 'Unknown student'}</span>
                  {request.student?.studentId && <span className="eh-secondary-cell">{request.student.studentId}</span>}
                </td>
                <td data-label="Request"><strong>{request.totalRequestedHours ?? 0} hours · {Number(request.totalCost || 0).toLocaleString()} EGP</strong><span className="eh-secondary-cell">{formatDate(request.createdAt)}</span></td>
                <td data-label="Advisor">{request.advisor?.fullName || 'Unknown Advisor'}</td>
                <td data-label="Decision & settlement"><span className={`eh-status eh-decision-${statusClass(request.coordinatorDecision)}`}>{request.coordinatorDecision || 'Unknown'}</span><span className="eh-secondary-cell">{request.settlementStatus || 'Unknown'}</span></td>
                <td className="eh-action-cell" data-label="Action">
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
