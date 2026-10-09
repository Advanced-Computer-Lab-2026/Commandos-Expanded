import { useEffect, useState } from 'react';
import Modal from '../admin/Modal';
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

  return <Modal title={`${course.courseCode} assigned slots`} subtitle={course.courseName} onClose={onClose}>
    <div className="modal-body">
      {result.loading && <p role="status">Loading assigned lecture, tutorial and lab details...</p>}
      {result.error && <div role="alert"><p className="form-error">{result.error}</p><button type="button" className="secondary" onClick={retry}>Retry</button></div>}
      {result.data && <>
        <p>Credit hours: <strong>{result.data.course.creditHours}</strong></p>
        {components.map(component => {
          const slots = result.data.slots.filter(slot => slot.componentType === component);
          return <section key={component} style={{ marginTop: 20 }}>
            <h3>{component[0].toUpperCase() + component.slice(1)}</h3>
            {!slots.length && <p className="help">No assigned {component} slot.</p>}
            {slots.map(slot => <dl key={slot.id} style={{ display: 'grid', gridTemplateColumns: '100px minmax(0, 1fr)', gap: '8px 16px', padding: 16, background: '#f6f8fc', borderRadius: 8, overflowWrap: 'anywhere' }}>
              <dt>Lecture group</dt><dd style={{ margin: 0 }}>{slot.groupNumber || 'Not set'}</dd>
              {slot.componentType !== 'lecture' && <><dt>{slot.componentType === 'lab' ? 'Lab number' : 'Tutorial number'}</dt><dd>{slot.tutorialNumber || 'Not set'}</dd></>}
              <dt>Day</dt><dd style={{ margin: 0 }}>{slot.day || 'Not set'}</dd>
              <dt>Time</dt><dd style={{ margin: 0 }}>{slot.startTime && slot.endTime ? `${slot.startTime} - ${slot.endTime}` : 'Not set'}</dd>
              <dt>Room</dt><dd style={{ margin: 0 }}>{slot.room || 'Not set'}</dd>
              <dt>Instructor</dt><dd style={{ margin: 0 }}>{slot.instructor || 'Not set'}</dd>
            </dl>)}
          </section>;
        })}
      </>}
    </div>
    <footer className="modal-actions"><button type="button" className="secondary" onClick={onClose}>Close</button></footer>
  </Modal>;
}
