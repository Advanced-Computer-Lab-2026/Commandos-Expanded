import './TimetableGrid.css';

const COMPONENT_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const minutes = time => {
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [hours, minute] = time.split(':').map(Number);
  return hours * 60 + minute;
};

export default function TimetableGrid({ slots = [], showCourseName = false, showDaysOff = false }) {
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
              className={`timetable-slot timetable-slot-${slot.componentType}`}
              style={{ top: minutes(slot.startTime) - start, height: minutes(slot.endTime) - minutes(slot.startTime) }}
              title={`${slot.courseCode || slot.course?.code || 'Course'} · ${COMPONENT_LABELS[slot.componentType] || 'Session'} · ${slot.room || 'Room pending'} · ${slot.startTime}–${slot.endTime}`}
            >
              <strong>{slot.courseCode || slot.course?.code || 'Course'}</strong>{showCourseName && slot.courseName && <span>{slot.courseName}</span>}<span>{COMPONENT_LABELS[slot.componentType] || 'Session'}</span><span>{slot.room || 'Location pending'}</span><span>{slot.startTime}–{slot.endTime}</span>
            </div>)}
          </div>)}
        </div>
      </div>
    </div>
  );
}
