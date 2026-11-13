import { useState, useEffect, useRef } from 'react';
import Modal from '../../components/admin/Modal';
import './RequestExtraHoursModal.css';
import { createExtraHoursRequest, fetchAvailableCoursesForExtraHours } from '../../api/extraHoursWorkflowApi';

const RequestExtraHoursModal = ({ studentId, termId, onClose, onSuccess }) => {
  const [courses, setCourses] = useState([]);
  const [selectedCourses, setSelectedCourses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    async function loadCourses() {
      if (!studentId || !termId) return;
      setLoading(true);
      setError(null);
      try {
        const data = await fetchAvailableCoursesForExtraHours(studentId, termId);
        if (active) setCourses(data);
      } catch (err) {
        if (active) setError(err.response?.data?.message || 'Failed to load available courses.');
      } finally {
        if (active) setLoading(false);
      }
    }
    loadCourses();
    return () => { active = false; };
  }, [studentId, termId]);

  const toggleCourse = (course) => {
    if (selectedCourses.find(c => c.courseCode === course.courseCode)) {
      setSelectedCourses(selectedCourses.filter(c => c.courseCode !== course.courseCode));
    } else {
      setSelectedCourses([...selectedCourses, { ...course, isRepeated: Boolean(course.isRepeated) }]);
    }
  };

  const calculateTotalHours = () => selectedCourses.reduce((sum, c) => sum + c.creditHours, 0);

  const calculateTotalCost = () => {
    return selectedCourses.reduce((sum, c) => {
      const rate = c.isRepeated ? 1000 : 800;
      return sum + (c.creditHours * rate);
    }, 0);
  };

  const handleSubmit = async () => {
    if (inFlight.current || loading || !selectedCourses.length) return;
    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await createExtraHoursRequest({
        studentId,
        termId,
        courses: selectedCourses,
      });
      onSuccess();
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create request.');
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Modal title="Request Extra Credit Hours" onClose={onClose} busy={submitting}>
      <div className="modal-body extra-hours-request-body">
        <p>Student ID: {studentId}</p>
        {loading && <p role="status">Loading eligible courses...</p>}
        {!loading && !error && courses.length === 0 && <p role="status">No eligible courses found for this student in the current term.</p>}
        <fieldset className="extra-hours-course-list" disabled={loading || submitting}>
          <legend className="sr-only">Eligible courses</legend>
          {!loading && courses.map(course => {
            const selected = selectedCourses.find(c => c.courseCode === course.courseCode);
            return <div key={course.courseCode} className={`extra-hours-course ${selected ? 'is-selected' : ''}`}>
              <label className="extra-hours-course-label">
                <input type="checkbox" checked={!!selected} onChange={() => toggleCourse(course)} />
                <span>{course.courseCode} - {course.courseTitle} ({course.creditHours}h)</span>
              </label>
              {selected && <label className="extra-hours-repeat">
                <input type="checkbox" checked={selected.isRepeated} disabled aria-label={`Repeat Course: ${course.courseCode}`} />
                Repeat Course
              </label>}
            </div>;
          })}
        </fieldset>
        <dl className="extra-hours-request-summary">
          <div><dt>Requested Extra Hours:</dt><dd>{calculateTotalHours()}</dd></div>
          <div><dt>Estimated Cost:</dt><dd>{calculateTotalCost()} EGP</dd></div>
        </dl>
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
      <div className="modal-actions">
        <button data-autofocus type="button" onClick={onClose} disabled={submitting} className="secondary">Cancel</button>
        <button type="button" onClick={handleSubmit} disabled={loading || submitting || selectedCourses.length === 0} className="primary">
          {submitting ? 'Submitting...' : 'Submit Request'}
        </button>
      </div>
    </Modal>
  );
};

export default RequestExtraHoursModal;
