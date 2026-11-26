import PortalState from '../../components/layout/PortalState';
import { useState, useEffect } from 'react';
import Modal from '../../components/admin/Modal';
import './extraHoursRequest.css';
import { createExtraHoursRequest, fetchAvailableCoursesForExtraHours, previewExtraHoursRequest } from '../../api/extraHoursWorkflowApi';

const RequestExtraHoursModal = ({ studentId, universityId, termId, standardAllowance, registeredHours, onClose, onSuccess }) => {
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
  const quote = checkedSelection ? validation.quote : null;
  // Req 60 has a separate full-course payment rule for project companions.
  const exceedsStandardAllowance = quote && Number.isFinite(quote.projectedTotalHours)
    && Number.isFinite(quote.standardAllowance) && quote.projectedTotalHours > quote.standardAllowance;
  const needsExtraHours = Boolean(quote && quote.extraHours > 0 && (exceedsStandardAllowance || quote.bachelorProject));
  const canSubmit = hasSelection && checkedSelection && validation.eligible && needsExtraHours && !loading;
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
    <Modal title="Request extra credit hours" subtitle="Select courses and review the calculated allowance and charges."
      onClose={onClose} busy={loading}>
      <div className="extra-hours-request-content">
        <p>Student ID: {universityId || 'Not recorded'}</p>
        <p>{quote?.bachelorProject ? 'Courses accompanying the Bachelor Project follow its full-course approval and payment rules.' : "Select the courses you want to request. A selected course that fits within the remaining standard allowance must be registered normally. Any leftover allowance is applied to requested courses in selection order; only the remaining extra credit hours are charged."}</p>

        <label className="course-search" htmlFor="extra-hours-course-search">
          <span>Search courses</span>
          <input id="extra-hours-course-search" type="search" placeholder="Course code or name"
            value={courseSearch} onChange={event => setCourseSearch(event.target.value)} />
        </label>
        {!loading && courses.length > 0 && <small role="status">{visibleCourses.length} of {courses.length} courses</small>}

        <div className="course-selection">
          {loading && <PortalState tone="loading" compact title="Loading eligible courses" />}
          {!loading && !error && courses.length === 0 && <PortalState compact title="No eligible courses for this term" />}
          {!loading && courses.length > 0 && visibleCourses.length === 0 && <PortalState tone="filtered" compact title="No matching courses" description="Try a different course code or name." />}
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
          {quote && !selectionError && !quote.bachelorProject && !exceedsStandardAllowance && <p className="extra-hours-allowance-note">Registered courses plus these additions total {quote.projectedTotalHours} hours, within the {quote.standardAllowance}-hour standard allowance. Register them through Select Schedule Courses; an extra-hours request is not needed.</p>}
        </div>

        <div className="summary-panel">
          <div className="summary-item"><span>Standard allowance:</span><strong>{quote?.standardAllowance ?? standardAllowance ?? '—'} hours</strong></div>
          <div className="summary-item"><span>Currently registered hours:</span><strong>{quote?.registeredHours ?? quote?.plannedOrdinaryHours ?? registeredHours ?? '—'}</strong></div>
          <div className="summary-item"><span>Selected course hours:</span><strong>{calculateTotalHours()}</strong></div>
          <div className="summary-item"><span>Other pending course hours:</span><strong>{quote?.reservedHours ?? '—'}</strong></div>
          <div className="summary-item"><span>Projected total / maximum:</span><strong>{quote ? `${quote.projectedTotalHours} / ${quote.maxAllowed}` : '—'}</strong></div>
          <div className="summary-item">
            <span style={{ opacity: 0.8 }}>Extra hours above allowance:</span>
            <strong style={{ fontSize: '1.1rem' }}>{quote?.extraHours ?? '—'}</strong>
          </div>
          <div className="summary-item">
            <span style={{ opacity: 0.8 }}>Estimated Cost:</span>
            <strong style={{ fontSize: '1.1rem' }}>{quote?.totalCost ?? '—'} EGP</strong>
          </div>
        </div>

        {quote?.courses?.map(course => <p key={course.courseCode}>{course.courseCode}: {course.extraCreditHours} extra credit hours × EGP {course.pricePerHour} per hour = EGP {course.subtotal}</p>)}

        {error && <div className="error-msg" role="alert">{error}</div>}

        <div className="modal-actions">
          <button type="button" onClick={onClose} className="secondary extra-hours-cancel">Cancel</button>
          <button
            onClick={handleSubmit}
            type="button"
            disabled={!canSubmit}
            className="primary extra-hours-submit"
          >
            {loading ? 'Submitting...' : 'Submit Request'}
          </button>
        </div>
      </div>
    </Modal>
  );
};

export default RequestExtraHoursModal;
