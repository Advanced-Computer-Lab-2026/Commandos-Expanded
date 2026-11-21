import TableDetailRow from '../layout/TableDetailRow';
import { formatDateTime } from '../../utils/presentation';
export default function ExtraHoursHistory({ history = [] }) {
  return <section aria-label="Extra-hours decision and settlement history">
    <h3>Decision and settlement history</h3>
    {!history.length ? <p>No history recorded.</p> : <div className="table-scroll"><table>
      <thead><tr><th>Date</th><th>Event</th><th>Status</th><th>Details</th></tr></thead>
      <tbody>{history.map(event => <TableDetailRow key={event.id}>
        <td>{event.at ? formatDateTime(event.at) : 'Not recorded'}</td>
        <td>{event.type}</td><td>{event.status}</td>
        <td style={{ whiteSpace: 'normal', overflowWrap: 'anywhere', maxWidth: 320 }}>{[event.staffName, event.provider, event.amount != null ? `EGP ${Number(event.amount).toFixed(2)}` : '', event.reference, event.note].filter(Boolean).join(' · ') || '—'}</td>
      </TableDetailRow>)}</tbody>
    </table></div>}
  </section>;
}
