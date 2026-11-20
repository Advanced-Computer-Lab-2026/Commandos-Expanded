import { weeklyTimeline } from '../../utils/timetableLayout';
import { useState } from 'react';
import { CalendarDays, Clock, Hash, MapPin, Users } from 'lucide-react';
import Modal from '../admin/Modal';
import './TimetableGrid.css';

const COMPONENT_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
export default function TimetableGrid({ slots = [], showCourseName = true, showDaysOff = true, slotActions = null }) {
  const [selectedSlot, setSelectedSlot] = useState(null);
  const { valid: validSlots, start, end, hours, days } = weeklyTimeline(slots);
  return (
    <div className="timetable-scroll" aria-label="Weekly schedule">
      {!slots.length && <p>No time slots have been assigned yet.</p>}
      {validSlots.length !== slots.length && <p>Some slots have incomplete day or time information.</p>}
      <div className="weekly-timeline" role="table" aria-label="Weekly schedule: days by time" style={{ '--timeline-hours': hours.length }}>
        <div className="weekly-timeline-heading" role="row"><span role="columnheader">Day / time</span><div className="weekly-timeline-hours">{hours.map(hour => <span role="columnheader" key={hour}>{String(Math.floor(hour / 60)).padStart(2, '0')}:00</span>)}</div></div>
        {days.map(({ day, meetings, lanes }) => <div className="weekly-timeline-row" role="row" key={day}>
          <strong role="rowheader">{day}</strong>
          <div className="weekly-timeline-track" role="cell" style={{ height: lanes * 68, '--timeline-hours': hours.length }}>
            {!meetings.length && <span className="weekly-day-off">{showDaysOff ? 'Day off' : 'No sessions'}</span>}
            {meetings.map(({ slot, lane, left, width }, index) => <button type="button"
              key={slot._id || slot.slotId || index} className={`weekly-meeting weekly-meeting--${slot.componentType}`}
              style={{ left: `${left}%`, width: `${width}%`, top: lane * 68 + 3 }} aria-haspopup="dialog"
              title={`${slot.courseCode || slot.course?.code || 'Course'} \u00b7 ${slot.startTime}\u2013${slot.endTime} \u00b7 ${slot.room || 'Room pending'}${showCourseName ? ` \u00b7 ${slot.courseName || slot.course?.name || ''}` : ''}`}
              aria-label={`${day}, ${slot.startTime} to ${slot.endTime}, ${slot.courseCode || slot.course?.code || 'Course'}, ${COMPONENT_LABELS[slot.componentType] || 'Session'}. Show details`}
              onClick={() => setSelectedSlot(slot)}>
              <strong>{slot.courseCode || slot.course?.code || 'Course'}</strong>
              <span>{COMPONENT_LABELS[slot.componentType] || 'Session'} &middot; {slot.startTime}&ndash;{slot.endTime}</span>
            </button>)}
          </div>
        </div>)}
        <p className="sr-only">Schedule runs from {start / 60}:00 to {end / 60}:00. Select any session for its location, course name and available actions.</p>
      </div>
      {selectedSlot && <Modal title={selectedSlot.courseName || selectedSlot.course?.name || 'Course details'} subtitle={selectedSlot.courseCode || selectedSlot.course?.code} onClose={()=>setSelectedSlot(null)}><div className="slot-detail">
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
