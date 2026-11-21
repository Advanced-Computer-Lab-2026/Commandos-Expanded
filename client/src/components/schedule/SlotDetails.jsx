import { CalendarDays, Clock } from 'lucide-react';
import './SlotDetails.css';

const labels = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };

export default function SlotDetails({ slot, showInstructor = false }) {
  const time = slot.startTime && slot.endTime ? `${slot.startTime} – ${slot.endTime}` : 'Not set';
  return <section className="slot-details" aria-label={`${labels[slot.componentType] || 'Session'} details`}>
    <h3>{labels[slot.componentType] || 'Session'}</h3>
    <dl className="slot-details-summary">
      <div><dt><CalendarDays size={16} aria-hidden="true" />Day</dt><dd>{slot.day || 'Not set'}</dd></div>
      <div><dt><Clock size={16} aria-hidden="true" />Time</dt><dd>{time}</dd></div>
    </dl>
    <dl className="slot-details-facts">
      <div><dt>Location</dt><dd>{slot.room || 'Not set'}</dd></div>
      <div><dt>Lecture group</dt><dd>{slot.groupNumber || 'Not set'}</dd></div>
      {slot.componentType !== 'lecture' && <div><dt>{slot.componentType === 'lab' ? 'Lab number' : 'Tutorial number'}</dt><dd>{slot.tutorialNumber || 'Not set'}</dd></div>}
      {showInstructor && <div><dt>Instructor</dt><dd>{slot.instructor || 'Not set'}</dd></div>}
    </dl>
  </section>;
}
