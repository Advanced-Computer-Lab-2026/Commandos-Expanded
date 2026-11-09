import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import './TimetableGrid.css';

const COMPONENT_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const minutes = time => {
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [hours, minute] = time.split(':').map(Number);
  return hours * 60 + minute;
};

export default function TimetableGrid({ slots = [], showCourseName = false, showDaysOff = false, slotActions = null }) {
  const [selectedSlot, setSelectedSlot] = useState(null);
  useEffect(() => {
    if (!selectedSlot) return undefined;
    const closeOnEscape = event => {
      if (event.key === 'Escape') setSelectedSlot(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [selectedSlot]);
  const validSlots = slots.filter(slot => DAYS.includes(slot.day)
    && minutes(slot.startTime) !== null && minutes(slot.endTime) !== null
    && minutes(slot.endTime) > minutes(slot.startTime));
  const start = Math.floor(Math.min(480, ...validSlots.map(slot => minutes(slot.startTime))) / 60) * 60;
  const end = Math.ceil(Math.max(1080, ...validSlots.map(slot => minutes(slot.endTime))) / 60) * 60;
  const hours = Array.from({ length: (end - start) / 60 }, (_, index) => start + index * 60);
  return (
    <div className="timetable-scroll" aria-label="Weekly schedule">
      {!slots.length && <p>No time slots have been assigned yet.</p>}
      {validSlots.length !== slots.length && <p>Some slots have incomplete day or time information.</p>}
      <div className="timetable">
        <div className="timetable-header"><span>Time</span>{DAYS.map(day => <span key={day}>{day}</span>)}</div>
        <div className="timetable-body" style={{ height: end - start }}>
          <div className="timetable-times">{hours.map(hour => <div key={hour}>{String(hour / 60).padStart(2, '0')}:00</div>)}</div>
          {DAYS.map(day => <div className="timetable-day" key={day}>
            {hours.map(hour => <div className="timetable-hour" key={hour} />)}
            {showDaysOff && !validSlots.some(slot => slot.day === day) && <span className="timetable-day-off">Day off</span>}
            {validSlots.filter(slot => slot.day === day).map((slot, index) => <div
              key={slot._id || slot.slotId || index}
              className={`timetable-slot timetable-slot-${slot.componentType} timetable-slot-interactive`}
              style={{ top: minutes(slot.startTime) - start, height: minutes(slot.endTime) - minutes(slot.startTime) }}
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
              <strong>{slot.courseCode || slot.course?.code || 'Course'}</strong>{showCourseName && slot.courseName && <span>{slot.courseName}</span>}<span>{COMPONENT_LABELS[slot.componentType] || 'Session'}</span><span>Lecture group {slot.groupNumber || 'Not set'}{slot.componentType !== 'lecture' && ` · ${slot.componentType === 'lab' ? 'Lab' : 'Tutorial'} ${slot.tutorialNumber || 'Not set'}`}</span>
                  <span>{slot.room || 'Location pending'}</span><span>{slot.startTime}–{slot.endTime}</span>
            </div>)}
          </div>)}
        </div>
      </div>
      {selectedSlot && <div className="timetable-detail-backdrop" onMouseDown={event => {
        if (event.target === event.currentTarget) setSelectedSlot(null);
      }}>
        <section className="timetable-detail" role="dialog" aria-modal="true" aria-labelledby="timetable-detail-title">
          <button type="button" className="timetable-detail-close" aria-label="Close course details" title="Close" onClick={() => setSelectedSlot(null)}>
            <X size={17} />
          </button>
          <p className="timetable-detail-eyebrow">{COMPONENT_LABELS[selectedSlot.componentType] || 'Session'}</p>
          <h2 id="timetable-detail-title">{selectedSlot.courseName || selectedSlot.course?.name || 'Course name unavailable'}</h2>
          <p className="timetable-detail-code">{selectedSlot.courseCode || selectedSlot.course?.code || 'Course'}</p>
          <dl>
            <div><dt>Day</dt><dd>{selectedSlot.day || 'Not set'}</dd></div>
            <div><dt>Time</dt><dd>{selectedSlot.startTime && selectedSlot.endTime ? `${selectedSlot.startTime} – ${selectedSlot.endTime}` : 'Not set'}</dd></div>
            <div><dt>Location</dt><dd>{selectedSlot.room || 'Not set'}</dd></div>
            {selectedSlot.groupNumber && <div><dt>Lecture group</dt><dd>{selectedSlot.groupNumber}</dd></div>}
            {selectedSlot.componentType !== 'lecture' && <div><dt>{selectedSlot.componentType === 'lab' ? 'Lab number' : 'Tutorial number'}</dt><dd>{selectedSlot.tutorialNumber || 'Not set'}</dd></div>}
          </dl>
          {typeof slotActions === 'function' && (
            <div style={{ marginTop: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {slotActions(selectedSlot, () => setSelectedSlot(null))}
            </div>
          )}
        </section>
      </div>}
    </div>
  );
}
