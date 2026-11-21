import { formatDate, formatMoney } from '../../utils/presentation';
import StatusBadge from '../layout/StatusBadge';
import PortalState from '../layout/PortalState';
import { openTableRow } from '../../utils/tableRowAction';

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
          </tr>
        </thead>
        <tbody>
          {requests.map(request => {
            return (
              <tr key={request._id} className="table-row-openable" onClick={event => openTableRow(event, () => onSelectRequest(request))}>
                <td data-label="Student">
                  <button type="button" className="text-button table-primary-action eh-primary-cell" onClick={() => onSelectRequest(request)}>{request.student?.fullName || 'Unknown student'}</button>
                  {request.student?.studentId && <span className="eh-secondary-cell">{request.student.studentId}</span>}
                </td>
                <td data-label="Request"><strong>{request.totalRequestedHours ?? 0} hours · {formatMoney(request.totalCost)}</strong><span className="eh-secondary-cell">{formatDate(request.createdAt)}</span></td>
                <td data-label="Advisor">{request.advisor?.fullName || 'Unknown Advisor'}</td>
                <td data-label="Decision & settlement"><StatusBadge>{request.coordinatorDecision || 'Unknown'}</StatusBadge><span className="eh-secondary-cell">{request.settlementStatus || 'Unknown'}</span></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default ExtraHoursRequestsTable;
