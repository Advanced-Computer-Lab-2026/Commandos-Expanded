import { useState } from 'react';
import { CalendarDays, Clock, Hash, MapPin, Users } from 'lucide-react';
import Modal from '../admin/Modal';
import './TimetableGrid.css';
import { buildWeeklySchedule, WEEKLY_PERIODS } from '../../utils/weeklySchedule';

const COMPONENT_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
export default function TimetableGrid({ slots = [], showCourseName = true, showDaysOff = true, slotActions = null }) {
  const [selectedSlot, setSelectedSlot] = useState(null);
  const { days, outside, invalidCount } = buildWeeklySchedule(slots);

  function sessionButton(slot, key) {
    return <button type="button" key={key}
      className={`timetable-slot timetable-slot-${slot.componentType} timetable-slot-interactive`}
      title={`${slot.courseCode || slot.course?.code || 'Course'} / ${slot.startTime}–${slot.endTime}`}
      aria-haspopup="dialog"
      aria-label={`Show details for ${slot.courseCode || slot.course?.code || 'course'} ${COMPONENT_LABELS[slot.componentType] || 'session'}, ${slot.day} ${slot.startTime} to ${slot.endTime}`}
      onClick={() => setSelectedSlot(slot)}>
      <strong>{slot.courseCode || slot.course?.code || 'Course'}</strong>
      {showCourseName && (slot.courseName || slot.course?.name) && <span title={slot.courseName || slot.course?.name}>{slot.courseName || slot.course?.name}</span>}
      <span>{COMPONENT_LABELS[slot.componentType] || 'Session'} / {slot.room || 'Location pending'}</span>
      <span className="timetable-slot-time">{slot.startTime}–{slot.endTime}</span>
    </button>;
  }

  return (
    <div className="weekly-schedule">
      {!slots.length && <p>No time slots have been assigned yet.</p>}
      {invalidCount > 0 && <p role="status">Some slots have incomplete day or time information.</p>}
      <div className="timetable-scroll weekly-period-scroll" role="region" aria-label="Weekly schedule" tabIndex={0}>
        <table className="timetable weekly-period-table">
          <caption className="sr-only">Weekly schedule. Days are rows; the five time slots are columns. Times run from 8:15 AM to 5:15 PM.</caption>
          <colgroup><col className="weekly-day-column" />{WEEKLY_PERIODS.map(period => <col key={period.s} />)}</colgroup>
          <thead><tr><th scope="col">Day</th>{WEEKLY_PERIODS.map(period => <th scope="col" key={period.s}>
            <strong>{period.title}</strong><span>{period.timeLabel}</span>
          </th>)}</tr></thead>
          {days.map(({ day, lanes, hasSessions }) => <tbody key={day}>
            {lanes.map((lane, laneIndex) => {
              const cells = [];
              for (let column = 0; column < WEEKLY_PERIODS.length;) {
                const session = lane.find(item => item.first === column);
                if (session) {
                  cells.push(<td key={column} colSpan={session.last - session.first + 1}>{sessionButton(session.slot)}</td>);
                  column = session.last + 1;
                } else {
                  cells.push(<td key={column} className="weekly-empty-cell"><span aria-hidden="true">—</span><span className="sr-only">No session</span></td>);
                  column++;
                }
              }
              return <tr key={laneIndex}>
                {laneIndex === 0 && <th scope="rowgroup" rowSpan={lanes.length}>{day}</th>}
                {!hasSessions ? <td colSpan={WEEKLY_PERIODS.length} className="weekly-day-off">{showDaysOff ? 'Day off / No sessions' : 'No sessions'}</td> : cells}
              </tr>;
            })}
          </tbody>)}
        </table>
      </div>
      {outside.length > 0 && <section className="weekly-outside-slots" aria-label="Sessions outside standard slots">
        <h3>Outside the five standard slots</h3>
        <div>{outside.map((slot, index) => <div key={slot._id || slot.slotId || index}><strong>{slot.day}</strong>{sessionButton(slot)}</div>)}</div>
      </section>}
      {selectedSlot && <Modal variant="sheet" title={selectedSlot.courseName || selectedSlot.course?.name || 'Course details'} subtitle={selectedSlot.courseCode || selectedSlot.course?.code} onClose={()=>setSelectedSlot(null)}><div className="slot-detail">
          <span className={`slot-detail-badge slot-detail-badge--${selectedSlot.componentType}`}>{COMPONENT_LABELS[selectedSlot.componentType] || 'Session'}</span>
          <dl className="slot-detail-list">
            <div><dt><CalendarDays size={16} aria-hidden="true" />Day</dt><dd>{selectedSlot.day || 'Not set'}</dd></div>
            <div><dt><Clock size={16} aria-hidden="true" />Time</dt><dd>{selectedSlot.startTime && selectedSlot.endTime ? `${selectedSlot.startTime} – ${selectedSlot.endTime}` : 'Not set'}</dd></div>
            <div><dt><MapPin size={16} aria-hidden="true" />Location</dt><dd>{selectedSlot.room || 'Not set'}</dd></div>
            {selectedSlot.groupNumber && <div><dt><Users size={16} aria-hidden="true" />Lecture group</dt><dd>{selectedSlot.groupNumber}</dd></div>}
            {selectedSlot.componentType !== 'lecture' && <div><dt><Hash size={16} aria-hidden="true" />{selectedSlot.componentType === 'lab' ? 'Lab number' : 'Tutorial number'}</dt><dd>{selectedSlot.tutorialNumber || 'Not set'}</dd></div>}
          </dl>
          {typeof slotActions === 'function' && (
            <div className="slot-detail-actions">
              {slotActions(selectedSlot, () => setSelectedSlot(null))}
            </div>
          )}
        </div></Modal>}
    </div>
  );
}
