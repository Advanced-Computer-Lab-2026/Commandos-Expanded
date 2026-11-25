import ClickableTableRow from '../common/ClickableTableRow';
import { formatDate, formatMoney } from '../../utils/presentation';
import StatusBadge from '../layout/StatusBadge';
import PortalState from '../layout/PortalState';

const ExtraHoursRequestsTable = ({ requests, onSelectRequest, filtered = false, onClearFilters }) => {
  if (!requests?.length) {
    return (
      <PortalState tone={filtered ? 'filtered' : 'empty'} title={filtered ? 'No matching extra-hours requests' : 'No extra-hours requests yet'} description={filtered ? 'No requests match the current student ID and filters. Clear them to see all requests.' : 'Applications will appear here when an advisor submits an extra-hours request.'} actionLabel={filtered && onClearFilters ? 'Clear search and filters' : undefined} onAction={filtered ? onClearFilters : undefined} />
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
          </tr>
        </thead>
        <tbody>
          {requests.map(request => {
            const pending = request.coordinatorDecision === 'Pending';
            return (
              <ClickableTableRow className={pending ? 'request-needs-review' : ''} key={request._id} onOpen={() => onSelectRequest(request)} label={`${pending ? 'Review' : 'View details for'} extra-hours request from ${request.student?.fullName || 'student'}`}>
                <td data-label="Student">
                  <span className="eh-primary-cell">{request.student?.fullName || 'Unknown student'}</span>
                  {request.student?.studentId && <span className="eh-secondary-cell">{request.student.studentId}</span>}
                </td>
                <td data-label="Request"><strong>{request.totalRequestedHours ?? 0} hours · {formatMoney(request.totalCost)}</strong><span className="eh-secondary-cell">{formatDate(request.createdAt)}</span></td>
                <td data-label="Advisor">{request.advisor?.fullName || 'Unknown Advisor'}</td>
                <td data-label="Decision & settlement"><StatusBadge>{pending ? 'Pending review' : request.coordinatorDecision || 'Unknown'}</StatusBadge><span className="eh-secondary-cell">{request.settlementStatus || 'Unknown'}</span></td>
              </ClickableTableRow>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default ExtraHoursRequestsTable;
