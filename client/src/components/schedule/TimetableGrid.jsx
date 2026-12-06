import PortalState from '../layout/PortalState';
import { useState } from 'react';
import { CalendarDays, Clock, Hash, MapPin, Users, Trash2 } from 'lucide-react';
import Modal from '../admin/Modal';
import PeriodTimetable from './PeriodTimetable';
import './TimetableGrid.css';

const COMPONENT_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const minutes = time => {
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [hours, minute] = time.split(':').map(Number);
  return hours * 60 + minute;
};

export default function TimetableGrid({ slots = [], showCourseName = true, showDaysOff = false, slotActions = null, fallbackTutorialNumber = null, compact = false, canRequestCourseDrop = false, courseDropRequests = {}, onRequestCourseDrop }) {
  const [selectedSlot, setSelectedSlot] = useState(null);
  const componentLabel = slot => {
    const label = COMPONENT_LABELS[slot.componentType] || 'Session';
    const number = slot.tutorialNumber || fallbackTutorialNumber;
    return ['tutorial', 'lab'].includes(slot.componentType) && number ? `${label} ${number}` : label;
  };
  const validSlots = slots.filter(slot => DAYS.includes(slot.day)
    && minutes(slot.startTime) !== null && minutes(slot.endTime) !== null
    && minutes(slot.endTime) > minutes(slot.startTime));
  return (
    <div className="timetable-scroll" aria-label="Weekly schedule">
      {validSlots.length !== slots.length && <PortalState tone="info" compact title="Some sessions could not be displayed" description="These sessions have incomplete day or time information." />}
      <PeriodTimetable compact={compact} slots={validSlots} showDaysOff={showDaysOff} renderSlot={slot => {
        const courseId = String(slot.course?._id ?? slot.course ?? '');
        const dropStatus = courseDropRequests[courseId];
        return <div className="period-session-group">
          <button
            type="button"
            className={`period-session is-${slot.componentType}`}
            aria-haspopup="dialog"
            aria-label={`Show details for ${slot.courseCode || slot.course?.code || 'course'} ${componentLabel(slot)}`}
            onClick={() => setSelectedSlot(slot)}
          >
            <strong>{slot.courseCode || slot.course?.code || 'Course'}</strong>
            {showCourseName && (slot.courseName || slot.course?.name) && <span>{slot.courseName || slot.course?.name}</span>}
            <span>{componentLabel(slot)}{slot.groupNumber && ` · Group ${slot.groupNumber}`}</span>
            <span className="timetable-slot-time">{slot.startTime}–{slot.endTime}</span>
            {slot.instructor && <span>{typeof slot.instructor === 'object' ? slot.instructor.fullName || slot.instructor.name : slot.instructor}</span>}
            <span>{slot.room || 'Location pending'}</span>
          </button>
          {dropStatus === 'Pending'
            ? <span className="period-drop-pending">Drop Pending</span>
            : canRequestCourseDrop && courseId && <button type="button" className="period-drop-action"
                aria-label={`Request to drop ${slot.courseCode || slot.course?.code || 'course'}`}
                onClick={() => onRequestCourseDrop?.(slot)}>
                <Trash2 size={12} aria-hidden="true" /> Drop
              </button>}
        </div>;
      }} />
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
