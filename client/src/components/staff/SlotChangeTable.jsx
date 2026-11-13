import StatusBadge from '../layout/StatusBadge';
import { componentLabels, formatDateTime, formatSlot } from './slotFormat';

/* Req 43: the request list. Selecting a row's Review button opens its details (Req 46). */
export default function SlotChangeTable({ items, selectedId, onSelect }) {
  return <div className="table-scroll"><table className="sc-table">
    <caption className="sr-only">Slot-change requests</caption>
    <thead><tr>
      <th scope="col">Student</th><th scope="col">Course</th><th scope="col">Slot to change</th>
      <th scope="col">Advisor</th><th scope="col">Submitted</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th>
    </tr></thead>
    <tbody>{items.map(request => <tr key={request.id} className={request.id === selectedId ? 'sc-row--selected' : undefined}>
      <td><strong>{request.student?.fullName ?? 'Unavailable student'}</strong>
        <span className="cell-subtitle">{request.student?.studentId ?? 'No student ID'}</span></td>
      <td><strong>{request.course.code}</strong><span className="cell-subtitle">{request.course.name}</span></td>
      <td><strong>{componentLabels[request.componentType] ?? request.componentType}</strong>
        <span className="cell-subtitle">{formatSlot(request.currentSlot)}</span></td>
      <td>{request.advisor?.fullName ?? <span className="muted">No advisor assigned</span>}</td>
      <td>{formatDateTime(request.submittedAt)}</td>
      <td><StatusBadge>{request.status}</StatusBadge></td>
      <td><button type="button" className="text-button portal-row-action" onClick={() => onSelect(request.id)}
        aria-label={`${request.status === 'Pending' ? 'Review' : 'View details for'} ${request.course.code} request from ${request.student?.fullName ?? 'student'}`}>{request.status === 'Pending' ? 'Review' : 'Details'}</button></td>
    </tr>)}</tbody>
  </table></div>;
}
