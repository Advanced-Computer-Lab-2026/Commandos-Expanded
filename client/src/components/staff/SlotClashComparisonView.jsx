import { componentLabels, formatSlot } from './slotFormat';

const seatText = slot => `${slot.remainingCapacity} of ${slot.maxCapacity} seats left`;
const meeting = slot => `${slot.day} ${slot.startTime}–${slot.endTime}`;

/*
 * Req 47: the student's current slot beside the other slots of the same type, with remaining seats and timetable clashes.
 * With `onSelect`, valid replacements can be picked (used by the approval step); without it the view is read-only.
 */
export default function SlotClashComparisonView({ comparison, selectedSlotId, onSelect }) {
  if (comparison.stale) {
    return <p className="sc-notice sc-notice--warning" role="status">{comparison.staleReason}</p>;
  }
  const { current, alternatives } = comparison;
  const type = componentLabels[comparison.request.componentType]?.toLowerCase() ?? comparison.request.componentType;

  return <div className="sc-compare">
    <div className="sc-compare__current">
      <span className="sc-compare__label">Current slot</span>
      <strong>{formatSlot(current)}</strong>
      <span className="muted">{seatText(current)}</span>
    </div>

    {alternatives.length === 0
      ? <p className="muted">No other {type} slots are offered for this course.</p>
      : <div role={onSelect ? 'radiogroup' : 'group'} aria-label={`Alternative ${type} slots for ${comparison.course.code}`} className="sc-alt-list">
        {alternatives.map(slot => <label key={slot.slotId} className={`sc-alt${slot.eligible ? '' : ' sc-alt--blocked'}${selectedSlotId === slot.slotId ? ' sc-alt--selected' : ''}`}>
          {onSelect && <input type="radio" name="replacement-slot" disabled={!slot.eligible} checked={selectedSlotId === slot.slotId}
            onChange={() => onSelect(slot.slotId)} />}
          <span className="sc-alt__body">
            <strong>{meeting(slot)}</strong>
            <span className="muted">Group {slot.groupNumber}{slot.tutorialNumber ? ` · ${slot.tutorialNumber}` : ''} · Room {slot.room}</span>
            <span className="sc-alt__flags">
              <span className={`sc-flag ${slot.hasSeats ? 'sc-flag--ok' : 'sc-flag--bad'}`}>{seatText(slot)}</span>
              {slot.clashes.length === 0
                ? <span className="sc-flag sc-flag--ok">No clash</span>
                : <span className="sc-flag sc-flag--bad">Clashes with {slot.clashes.map(clash => `${clash.courseCode} ${clash.componentType} (${meeting(clash)})`).join(', ')}</span>}
              <span className={`sc-flag ${slot.eligible ? 'sc-flag--ok' : 'sc-flag--bad'}`}>{slot.eligible ? 'Available' : 'Not available'}</span>
            </span>
            {slot.reasons.filter(reason => !['clash', 'full'].includes(reason.code)).map(reason =>
              <span key={reason.code} className="muted">{reason.message}</span>)}
          </span>
        </label>)}
      </div>}
  </div>;
}
