import { useState } from 'react';
import { CalendarDays, Clock, Hash, MapPin, Users } from 'lucide-react';
import Modal from '../admin/Modal';
import './TimetableGrid.css';

const COMPONENT_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const minutes = time => {
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [hours, minute] = time.split(':').map(Number);
  return hours * 60 + minute;
};

export default function TimetableGrid({ slots = [], showCourseName = true, showDaysOff = false, slotActions = null }) {
  const [selectedSlot, setSelectedSlot] = useState(null);
  const validSlots = slots.filter(slot => DAYS.includes(slot.day)
    && minutes(slot.startTime) !== null && minutes(slot.endTime) !== null
    && minutes(slot.endTime) > minutes(slot.startTime));
  const start = Math.floor(Math.min(480, ...validSlots.map(slot => minutes(slot.startTime))) / 60) * 60;
  const end = Math.ceil(Math.max(1080, ...validSlots.map(slot => minutes(slot.endTime))) / 60) * 60;
  const hours = Array.from({ length: (end - start) / 60 }, (_, index) => start + index * 60);
  const dayLayouts = DAYS.map(day => {
    const laneEnds = [];
    const sessions = validSlots.filter(slot => slot.day === day)
      .sort((a, b) => minutes(a.startTime) - minutes(b.startTime))
      .map(slot => {
        const slotStart = minutes(slot.startTime);
        let lane = laneEnds.findIndex(laneEnd => laneEnd <= slotStart);
        if (lane < 0) lane = laneEnds.length;
        laneEnds[lane] = minutes(slot.endTime);
        return { slot, lane };
      });
    return { day, sessions, lanes: Math.max(1, laneEnds.length) };
  });
  const totalMinutes = end - start;
  return (
    <div className="timetable-scroll" aria-label="Weekly schedule">
      {!slots.length && <p>No time slots have been assigned yet.</p>}
      {validSlots.length !== slots.length && <p>Some slots have incomplete day or time information.</p>}
      <div className="timetable">
        <div className="timetable-header"><span className="timetable-corner">Day / time</span><div className="timetable-hour-headings" style={{ '--hour-count': hours.length }}>{hours.map(hour => <span key={hour}>{String(hour / 60).padStart(2, '0')}:00</span>)}</div></div>
        <div className="timetable-body">
          {dayLayouts.map(({ day, sessions, lanes }) => <div className="timetable-row" key={day}>
            <div className="timetable-day-label">{day}</div>
            <div className="timetable-day-track" style={{ height: lanes * 68, '--hour-count': hours.length }}>
              <div className="timetable-hour-grid" aria-hidden="true">{hours.map(hour => <span key={hour} />)}</div>
              {showDaysOff && sessions.length === 0 && <span className="timetable-day-off">Day off</span>}
              {sessions.map(({ slot, lane }, index) => <div
              key={slot._id || slot.slotId || index}
              className={`timetable-slot timetable-slot-${slot.componentType} timetable-slot-interactive`}
              style={{ left: `calc(${(minutes(slot.startTime) - start) / totalMinutes * 100}% + 1px)`, width: `calc(${(minutes(slot.endTime) - minutes(slot.startTime)) / totalMinutes * 100}% - 2px)`, top: lane * 68 + 1, height: 66 }}
              title={`${slot.courseCode || slot.course?.code || 'Course'} · ${COMPONENT_LABELS[slot.componentType] || 'Session'} · ${slot.room || 'Room pending'} · ${slot.startTime}–${slot.endTime}`}
              role="button"
              aria-haspopup="dialog"
              tabIndex={0}
              aria-label={`Show details for ${slot.courseCode || slot.course?.code || 'course'} ${COMPONENT_LABELS[slot.componentType] || 'session'}`}
              onClick={() => setSelectedSlot(slot)}
              onKeyDown={event => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setSelectedSlot(slot);
                }
              }}
            >
              <strong>{slot.courseCode || slot.course?.code || 'Course'}</strong>
              {showCourseName && (slot.courseName || slot.course?.name) && <span title={slot.courseName || slot.course?.name}>{slot.courseName || slot.course?.name}</span>}
              <span>{COMPONENT_LABELS[slot.componentType] || 'Session'} · {slot.room || 'Location pending'}</span>
              <span className="timetable-slot-time">{slot.startTime}–{slot.endTime}</span>
            </div>)}
            </div>
          </div>)}
        </div>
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
