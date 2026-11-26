import PortalState from '../layout/PortalState';
import { componentLabels } from './slotFormat';

const seatText = slot => `${slot.remainingCapacity} of ${slot.maxCapacity} seats left`;
const meeting = slot => `${slot.day} ${slot.startTime}-${slot.endTime}`;

/* Req 47: show availability and every clash/restriction; only eligible slots may be selected. */
export default function SlotClashComparisonView({ comparison, selectedSlotId, onSelect }) {
  if (comparison.stale) return <p className="sc-notice sc-notice--warning" role="status">{comparison.staleReason}</p>;
  const { alternatives } = comparison;
  const type = componentLabels[comparison.request.componentType]?.toLowerCase() ?? comparison.request.componentType;
  if (!alternatives.length) return <PortalState compact title={`No alternative ${type} slots`} description="This course has no other slots of this type." />;
  return <div className="table-scroll"><table className="sc-replacement-table"><caption className="sr-only">Alternative {type} slots for {comparison.course.code}</caption><thead><tr>
    {onSelect && <th scope="col">Choose</th>}<th scope="col">Day &amp; time</th><th scope="col">Group / {type}</th><th scope="col">Room</th><th scope="col">Seats left</th><th scope="col">Clashes &amp; availability</th>
  </tr></thead><tbody>{alternatives.map(slot => <tr key={slot.slotId} className={selectedSlotId === slot.slotId ? 'sc-replacement-selected' : !slot.eligible ? 'sc-replacement-blocked' : ''}>
    {onSelect && <td><input type="radio" name="replacement-slot" aria-label={`Select ${type} ${slot.tutorialNumber || ''}, group ${slot.groupNumber}, ${meeting(slot)}`} disabled={!slot.eligible} checked={selectedSlotId === slot.slotId} onChange={() => onSelect(slot.slotId)} /></td>}
    <td>{meeting(slot)}</td><td>Group {slot.groupNumber}{slot.tutorialNumber ? ` - ${componentLabels[comparison.request.componentType]} ${slot.tutorialNumber}` : ''}</td><td>{slot.room}</td><td className={slot.hasSeats ? 'sc-replacement-ok' : 'sc-replacement-error'}>{seatText(slot)}</td>
    <td><span className={slot.clashes.length ? 'sc-replacement-error' : 'sc-replacement-ok'}>{slot.clashes.length ? `Clashes with ${slot.clashes.map(clash => `${clash.courseCode} ${clash.componentType} (${meeting(clash)})`).join(', ')}` : 'No clash'}</span><strong className={slot.eligible ? 'sc-replacement-ok' : 'sc-replacement-error'}>{slot.eligible ? 'Available' : 'Not available'}</strong>{slot.reasons.map(reason => <p key={reason.code}>{reason.message}</p>)}</td>
  </tr>)}</tbody></table></div>;
}
