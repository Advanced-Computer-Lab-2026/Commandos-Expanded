import { useEffect, useState } from 'react';
import Modal from '../admin/Modal';
import SlotDetails from '../schedule/SlotDetails';
import { getMyRegisteredCourseSlots } from '../../api/studentScheduleViewApi';

const components = ['lecture', 'tutorial', 'lab'];

export default function CourseSlotDetailModal({ course, onClose }) {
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

  return <Modal variant="sheet" title={`${course.courseCode} assigned slots`} subtitle={course.courseName} onClose={onClose}>
    <div className="slot-detail-content">
      {result.loading && <p role="status">Loading assigned lecture, tutorial and lab details...</p>}
      {result.error && <div role="alert"><p className="form-error">{result.error}</p><button type="button" className="secondary" onClick={retry}>Retry</button></div>}
      {result.data && <>
        <p>Credit hours: <strong>{result.data.course.creditHours}</strong></p>
        {components.map(component => {
          const slots = result.data.slots.filter(slot => slot.componentType === component);
          return <section key={component} className="slot-course-component">
            {!slots.length && <p className="help">No assigned {component} slot.</p>}
            {slots.map(slot => <SlotDetails key={slot.id} slot={slot} showInstructor />)}
          </section>;
        })}
      </>}
    </div>
    <footer className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Close</button></footer>
  </Modal>;
}
