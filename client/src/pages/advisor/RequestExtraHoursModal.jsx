import { useState, useEffect } from 'react';
import { createExtraHoursRequest, fetchAvailableCoursesForExtraHours, previewExtraHoursRequest } from '../../api/extraHoursWorkflowApi';

const RequestExtraHoursModal = ({ studentId, universityId, termId, standardAllowance, onClose, onSuccess }) => {
  const [courses, setCourses] = useState([]);
  const [selectedCourses, setSelectedCourses] = useState([]);
  const [courseSearch, setCourseSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [validation, setValidation] = useState(null);
  const selectionKey = JSON.stringify([studentId, termId, selectedCourses.map(course => course.courseId)]);
  const hasSelection = selectedCourses.length > 0;
  const checkedSelection = validation?.key === selectionKey;
  const checking = hasSelection && !checkedSelection;
  const selectionError = hasSelection && checkedSelection && !validation.eligible ? validation.message : '';
  const canSubmit = hasSelection && checkedSelection && validation.eligible && !loading;
  const quote = checkedSelection ? validation.quote : null;
  const searchTerm = courseSearch.toLowerCase().replace(/\s+/g, '');
  const visibleCourses = courses.filter(course => `${course.courseCode} ${course.courseTitle}`.toLowerCase().replace(/\s+/g, '').includes(searchTerm));

  useEffect(() => {
    if (!selectedCourses.length) return;
    const controller = new AbortController();
    previewExtraHoursRequest({ studentId, termId, courses: selectedCourses }, controller.signal)
      .then(result => {
        if (!controller.signal.aborted) setValidation({ key: selectionKey, ...result });
      })
      .catch(err => {
        if (!controller.signal.aborted) setValidation({ key: selectionKey, eligible: false,
          message: err.response?.data?.message || 'Could not check these courses. Select them again to retry.' });
      });
    return () => controller.abort();
  }, [studentId, termId, selectedCourses, selectionKey]);

  useEffect(() => {
    async function loadCourses() {
      if (!studentId || !termId) return;
      setLoading(true);
      setError(null);
      try {
        const data = await fetchAvailableCoursesForExtraHours(studentId, termId);
        setCourses(data);
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to load available courses.');
      } finally {
        setLoading(false);
      }
    }
    loadCourses();
  }, [studentId, termId]);

  const toggleCourse = (course) => {
    setError(null);
    setValidation(null);
    if (selectedCourses.find(c => c.courseCode === course.courseCode)) {
      setSelectedCourses(selectedCourses.filter(c => c.courseCode !== course.courseCode));
    } else {
      setSelectedCourses([...selectedCourses, { ...course, isRepeated: Boolean(course.isRepeated) }]);
    }
  };

  const calculateTotalHours = () => selectedCourses.reduce((sum, c) => sum + c.creditHours, 0);

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setLoading(true);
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
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content">
        <h2 style={{ marginTop: 0 }}>Request Extra Credit Hours</h2>
        <p>Student ID: {universityId || 'Not recorded'}</p>
        <p>The standard allowance is assumed. Selected courses count as extra hours.</p>

        <label className="course-search" htmlFor="extra-hours-course-search">
          <span>Search courses</span>
          <input id="extra-hours-course-search" type="search" placeholder="Course code or name"
            value={courseSearch} onChange={event => setCourseSearch(event.target.value)} />
        </label>
        {!loading && courses.length > 0 && <small role="status">{visibleCourses.length} of {courses.length} courses</small>}

        <div className="course-selection">
          {loading && <p style={{ textAlign: 'center', opacity: 0.7 }}>Loading eligible courses...</p>}
          {!loading && !error && courses.length === 0 && <p style={{ textAlign: 'center', opacity: 0.7 }}>No eligible courses found for this student in the current term.</p>}
          {!loading && courses.length > 0 && visibleCourses.length === 0 && <p>No courses match your search.</p>}
          {!loading && visibleCourses.map(course => (
            <div key={course.courseCode} className={`course-item ${selectedCourses.find(c => c.courseCode === course.courseCode) ? 'selected' : ''}`}>
              <input
                type="checkbox"
                checked={!!selectedCourses.find(c => c.courseCode === course.courseCode)}
                onChange={() => toggleCourse(course)}
                aria-label={`${course.courseCode} - ${course.courseTitle}`}
                aria-describedby="extra-hours-selection-status"
                disabled={loading}
              />
              <span style={{ flex: 1, marginLeft: '0.5rem' }}>{course.courseCode} - {course.courseTitle} ({course.creditHours}h)</span>
              {selectedCourses.find(c => c.courseCode === course.courseCode)?.isRepeated && (
                <span className="repeat-course-status">Repeat course</span>
              )}
            </div>
          ))}
        </div>

        <div id="extra-hours-selection-status" aria-live="polite" aria-atomic="true">
          {checking && <p>Checking selected courses…</p>}
          {selectionError && <p className="error-msg">{selectionError}</p>}
        </div>

        <div className="summary-panel">
          <div className="summary-item"><span>Standard allowance:</span><strong>{quote?.standardAllowance ?? standardAllowance ?? '—'} hours</strong></div>
          <div className="summary-item"><span>Assumed ordinary-course hours:</span><strong>{quote?.plannedOrdinaryHours ?? '—'}</strong></div>
          <div className="summary-item"><span>Selected course hours:</span><strong>{calculateTotalHours()}</strong></div>
          <div className="summary-item">
            <span style={{ opacity: 0.8 }}>Extra hours above allowance:</span>
            <strong style={{ fontSize: '1.1rem' }}>{quote?.extraHours ?? '—'}</strong>
          </div>
          <div className="summary-item">
            <span style={{ opacity: 0.8 }}>Estimated Cost:</span>
            <strong style={{ fontSize: '1.1rem' }}>{quote?.totalCost ?? '—'} EGP</strong>
          </div>
        </div>

        {quote?.courses?.map(course => <p key={course.courseCode}>{course.courseCode}: {Number(course.extraCreditHours.toFixed(3))} billable hours × {course.pricePerHour} EGP = {course.subtotal} EGP</p>)}

        {error && <div className="error-msg" role="alert">{error}</div>}

        <div className="modal-actions">
          <button onClick={onClose} className="secondary-btn">Cancel</button>
          <button
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="primary-btn"
          >
            {loading ? 'Submitting...' : 'Submit Request'}
          </button>
        </div>

        <style jsx>{`
          .modal-overlay {
            position: fixed;
            top: 0; left: 0; right: 0; bottom: 0;
            background: rgba(0,0,0,0.7);
            display: flex; justify-content: center; align-items: center;
            z-index: 1000;
            backdrop-filter: blur(4px);
          }
          .modal-content {
            background: var(--bg);
            color: var(--text);
            padding: 2rem;
            border-radius: 12px;
            width: 550px;
            max-width: calc(100vw - 32px);
            max-height: 90vh;
            overflow-y: auto;
            box-sizing: border-box;
            border: 1px solid var(--border);
            box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04);
          }
          .course-selection {
            margin: 1.5rem 0;
            display: flex;
            flex-direction: column;
            gap: 0.75rem;
            max-height: 300px;
            overflow-y: auto;
            padding-right: 0.5rem;
          }
          .course-search {
            display: grid;
            gap: 6px;
            margin: 16px 0 6px;
            font-size: 0.9rem;
          }
          .course-search input {
            width: 100%;
            box-sizing: border-box;
            padding: 8px 10px;
            border: 1px solid var(--border);
            border-radius: 6px;
            color: inherit;
            background: var(--bg);
            font: inherit;
          }
          .course-item {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            padding: 0.75rem;
            border: 1px solid var(--border);
            border-radius: 6px;
            transition: all 0.2s;
          }
          .course-item.selected {
            background: var(--accent-bg);
            border-color: var(--accent);
            box-shadow: 0 0 0 1px var(--accent);
          }
          .repeat-course-status {
            margin-left: auto;
            font-size: 0.8rem;
            font-weight: 700;
            cursor: default;
          }
          .summary-panel {
            background: var(--code-bg);
            padding: 1.25rem;
            border-radius: 8px;
            margin-bottom: 1.5rem;
            border: 1px solid var(--border);
          }
          .summary-item {
            display: flex;
            justify-content: space-between;
            margin-bottom: 0.5rem;
          }
          .error-msg {
            color: #ff4d4f;
            margin-bottom: 1rem;
            font-size: 0.9rem;
            padding: 0.5rem;
            background: rgba(255, 77, 79, 0.1);
            border-radius: 4px;
            text-align: center;
          }
          .modal-actions {
            display: flex;
            justify-content: flex-end;
            gap: 1rem;
          }
          .primary-btn {
            background: var(--accent);
            color: white;
            border: none;
            padding: 0.6rem 1.2rem;
            border-radius: 6px;
            cursor: pointer;
            font-weight: 600;
            transition: opacity 0.2s;
          }
          .primary-btn:hover {
            opacity: 0.9;
          }
          .primary-btn:disabled {
            background: #ccc;
            cursor: not-allowed;
          }
          .secondary-btn {
            background: transparent;
            color: var(--text);
            border: 1px solid var(--border);
            padding: 0.6rem 1.2rem;
            border-radius: 6px;
            cursor: pointer;
            transition: background 0.2s;
          }
          .secondary-btn:hover {
            background: var(--code-bg);
          }
        `}</style>
      </div>
    </div>
  );
};

export default RequestExtraHoursModal;
