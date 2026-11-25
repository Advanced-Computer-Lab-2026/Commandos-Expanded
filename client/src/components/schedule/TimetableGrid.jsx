import PortalSelect from '../common/PortalSelect';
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

export default function TimetableGrid({ slots = [], showCourseName = true, showDaysOff = false, slotActions = null, fallbackTutorialNumber = null }) {
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [agendaDay,setAgendaDay] = useState('Saturday');
  const componentLabel = slot => {
    const label = COMPONENT_LABELS[slot.componentType] || 'Session';
    const number = slot.tutorialNumber || fallbackTutorialNumber;
    return ['tutorial', 'lab'].includes(slot.componentType) && number ? `${label} ${number}` : label;
  };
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
      <div className="student-day-agenda"><label>Day<PortalSelect label="Day" value={agendaDay} onChange={event=>setAgendaDay(event.target.value)}>{DAYS.map(day=><option key={day}>{day}</option>)}</PortalSelect></label><h3>{agendaDay}</h3>{validSlots.filter(slot=>slot.day===agendaDay).map((slot,index)=><button type="button" key={slot._id||slot.slotId||index} onClick={()=>setSelectedSlot(slot)}><strong>{slot.courseCode||slot.course?.code||'Course'} · {componentLabel(slot)}</strong>{showCourseName && <span>{slot.courseName || slot.course?.name}</span>}<span>{slot.startTime}–{slot.endTime} · {slot.room||'Room pending'}</span></button>)}{!validSlots.some(slot=>slot.day===agendaDay)&&<p>Day off · No sessions assigned.</p>}</div>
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
              title={`${slot.courseCode || slot.course?.code || 'Course'} · ${componentLabel(slot)} · ${slot.room || 'Room pending'} · ${slot.startTime}–${slot.endTime}`}
              role="button"
              aria-haspopup="dialog"
              tabIndex={0}
              aria-label={`Show details for ${slot.courseCode || slot.course?.code || 'course'} ${componentLabel(slot)}`}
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
              <span>{componentLabel(slot)}</span>
              <span className="timetable-slot-time">{slot.startTime}–{slot.endTime}</span>
              <span title={slot.room}>{slot.room || 'Location pending'}</span>
            </div>)}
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
            {selectedSlot.componentType !== 'lecture' && <div><dt><Hash size={16} aria-hidden="true" />{selectedSlot.componentType === 'lab' ? 'Lab number' : 'Tutorial number'}</dt><dd>{selectedSlot.tutorialNumber || fallbackTutorialNumber || 'Not set'}</dd></div>}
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
