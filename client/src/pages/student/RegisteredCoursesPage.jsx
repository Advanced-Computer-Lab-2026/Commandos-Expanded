import { useEffect, useState } from 'react';
import { getMyRegisteredCourses } from '../../api/studentScheduleViewApi';
import RegisteredCoursesList from '../../components/student/RegisteredCoursesList';
import CourseSlotDetailModal from '../../components/student/CourseSlotDetailModal';
import { useAuth } from '../../context/authSession';
import Modal from '../../components/admin/Modal';
import { getMyCourseDropRequests, submitCourseDropRequest } from '../../api/courseDropRequestApi';
import '../schedule/studentSchedules.css';

export default function RegisteredCoursesPage() {
  const { user } = useAuth();
  const calendarView = ['Normal Student', 'Advising Student'].includes(user?.role);
  const [result, setResult] = useState({ data: null, loading: true, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedCourse, setSelectedCourse] = useState(null);
  const [dropRequests, setDropRequests] = useState({ requests: {}, loading: true, error: '' });
  const [dropCourse, setDropCourse] = useState(null);
  const [dropReason, setDropReason] = useState('');
  const [dropError, setDropError] = useState('');
  const [dropSubmitting, setDropSubmitting] = useState(false);
  const [notice, setNotice] = useState('');
  const canRequestCourseDrop = user?.role === 'Advising Student'
    && result.data?.schedule?.status === 'Ready for Student Review';

  useEffect(() => {
    if (!canRequestCourseDrop) return;
    let active = true;
    getMyCourseDropRequests().then(data => {
      if (!active) return;
      const requests = {};
      for (const request of data.requests || []) {
        if (!(request.courseId in requests)) requests[request.courseId] = request.status;
      }
      setDropRequests({ requests, loading: false, error: '' });
    }).catch(error => {
      if (active) setDropRequests({ requests: {}, loading: false, error: error.response?.data?.message || 'Could not check existing drop requests. Reload the page to try again.' });
    });
    return () => { active = false; };
  }, [canRequestCourseDrop, reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    getMyRegisteredCourses(controller.signal)
      .then(data => { if (!controller.signal.aborted) setResult({ data, loading: false, error: '' }); })
      .catch(error => {
        if (!controller.signal.aborted) setResult({ data: null, loading: false, error: error.response?.data?.message || 'Could not load your registered courses.' });
      });
    return () => controller.abort();
  }, [reloadKey]);

  function reload() {
    setSelectedCourse(null);
    setResult({ data: null, loading: true, error: '' });
    setReloadKey(key => key + 1);
    setDropRequests({ requests: {}, loading: true, error: '' });
  }

  async function requestDrop(event) {
    event.preventDefault();
    if (!canRequestCourseDrop || !dropCourse || !dropReason.trim() || dropSubmitting) return;
    setDropSubmitting(true);
    setDropError('');
    try {
      await submitCourseDropRequest({ courseId: dropCourse.id, termId: result.data.term.id, reason: dropReason.trim() });
      setDropRequests(previous => ({ ...previous, requests: { ...previous.requests, [dropCourse.id]: 'Pending' } }));
      setDropCourse(null);
      setDropReason('');
      setNotice('Drop request submitted. The course remains registered until your Advisor approves it.');
    } catch (error) {
      setDropError(error.response?.data?.message || 'The drop request could not be submitted. Please try again.');
    } finally {
      setDropSubmitting(false);
    }
  }

  const data = result.data;
  return <div className="registered-courses-page">
    {result.loading && <div className="resource-state" role="status"><p>Loading your registered courses...</p></div>}
    {result.error && <div className="resource-state" role="alert"><p className="form-error">{result.error}</p><button type="button" className="secondary" onClick={reload}>Retry</button></div>}
    {notice && <p className="drop-request-notice" role="status">{notice}</p>}
    {canRequestCourseDrop && dropRequests.error && <p className="form-error" role="alert">{dropRequests.error}</p>}
    {data && <RegisteredCoursesList viewOnly={calendarView} courses={data.courses} totalRegisteredHours={data.totalRegisteredHours} onSelectCourse={setSelectedCourse}
      canRequestCourseDrop={canRequestCourseDrop} courseDropRequests={dropRequests.requests} dropUnavailable={dropRequests.loading || Boolean(dropRequests.error)}
      onRequestCourseDrop={course => { setDropCourse(course); setDropReason(''); setDropError(''); setNotice(''); }} />}
    {selectedCourse && <CourseSlotDetailModal calendarView={calendarView} key={selectedCourse.id} course={selectedCourse} onClose={() => setSelectedCourse(null)} />}
    {dropCourse && <Modal title="Request to Drop Course" subtitle={`${dropCourse.courseCode} · ${dropCourse.courseName}`} busy={dropSubmitting} onClose={() => setDropCourse(null)}>
      <form className="course-drop-modal" onSubmit={requestDrop}>
        <p className="course-drop-warning">Submitting a request does not remove the course. Your Advisor must review it first.</p>
        <label>Reason
          <textarea data-autofocus required maxLength={2000} rows={5} value={dropReason} onChange={event => setDropReason(event.target.value)} />
        </label>
        {dropError && <p className="form-error" role="alert">{dropError}</p>}
        <div className="modal-actions">
          <button type="button" className="secondary" disabled={dropSubmitting} onClick={() => setDropCourse(null)}>Cancel</button>
          <button type="submit" className="course-drop-submit" disabled={dropSubmitting || !dropReason.trim()}>{dropSubmitting ? 'Submitting…' : 'Submit request'}</button>
        </div>
      </form>
    </Modal>}
  </div>;
}
