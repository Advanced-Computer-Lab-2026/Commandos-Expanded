import PortalState from '../layout/PortalState';
import { useEffect, useState } from 'react';
import Modal from '../admin/Modal';
import SlotDetails from '../schedule/SlotDetails';
import TimetableGrid from '../schedule/TimetableGrid';
import { getMyRegisteredCourseSlots } from '../../api/studentScheduleViewApi';

const components = ['lecture', 'tutorial', 'lab'];

export default function CourseSlotDetailModal({ course, onClose, calendarView = false }) {
  const [result, setResult] = useState({ data: null, loading: true, error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getMyRegisteredCourseSlots(course.id, controller.signal)
      .then(data => { if (!controller.signal.aborted) setResult({ data, loading: false, error: '' }); })
      .catch(error => {
        if (!controller.signal.aborted) setResult({ data: null, loading: false, error: error.response?.data?.message || 'Could not load assigned slots.' });
      });
    return () => controller.abort();
  }, [course.id, reloadKey]);

  function retry() {
    setResult({ data: null, loading: true, error: '' });
    setReloadKey(key => key + 1);
  }

  return <Modal title={`${course.courseCode} assigned slots`} subtitle={calendarView ? undefined : course.courseName} hideHeadingText={calendarView} onClose={onClose}>
    <div className={`slot-detail-content${calendarView ? ' course-slot-calendar' : ''}`}>
      {result.loading && <PortalState tone="loading" compact title="Loading assigned lecture, tutorial and lab details" />}
      {result.error && <div role="alert"><p className="form-error">{result.error}</p><button type="button" className="secondary" onClick={retry}>Retry</button></div>}
      {result.data && (calendarView ? <TimetableGrid slots={result.data.slots.filter(slot => !slot.courseId || slot.courseId === course.id).map(slot => ({ ...slot, courseCode: course.courseCode, courseName: course.courseName }))} showCourseName /> : <>
        <p>Credit hours: <strong>{result.data.course.creditHours}</strong></p>
        {components.map(component => {
          const slots = result.data.slots.filter(slot => slot.componentType === component);
          return <section key={component} className="slot-course-component">
            {!slots.length && <p className="help">No assigned {component} slot.</p>}
            {slots.map(slot => <SlotDetails key={slot.id} slot={slot} showInstructor />)}
          </section>;
        })}
      </>)}
    </div>
    {!calendarView && <footer className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Close</button></footer>}
  </Modal>;
}
