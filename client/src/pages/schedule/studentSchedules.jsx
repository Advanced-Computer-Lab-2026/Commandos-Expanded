import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import ScheduleCalendarActions from '../../components/student/ScheduleCalendarActions';
import { useAuth } from '../../context/authSession';
import { viewStudentSchedule } from '../../api/viewStudentScheduleApi';
import { getStudentDetail } from '../../api/studentDetailApi';
import TimetableGrid from '../../components/schedule/TimetableGrid';
import PortalState from '../../components/layout/PortalState';
import PrintScheduleButton from '../../components/student/PrintScheduleButton';
import Modal from '../../components/admin/Modal';
import SuccessNotice from '../../components/admin/SuccessNotice';
import { AlertTriangle, CircleCheck, Send, X } from 'lucide-react';
import { getMyCourseDropRequests, submitCourseDropRequest } from '../../api/courseDropRequestApi';
import './studentSchedules.css';

const createCourseDropToast = status => {
  const rejected = status === 'Rejected';
  return {
    id: Date.now(),
    variant: rejected ? 'error' : 'success',
    title: `Course drop request ${rejected ? 'rejected' : 'approved'}`,
    message: `Course drop request ${rejected ? 'rejected' : 'approved'}. Your schedule has been updated.`,
  };
};

const StudentSchedulePage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { id } = useParams();
  const studentId = id || user?._id;
  const selfSchedule = !id && ['Normal Student', 'Advising Student'].includes(user?.role);
  const [schedule, setSchedule] = useState(null);
  const [error, setError] = useState(null);
  const [exportError, setExportError] = useState('');
  const [assignmentStudent, setAssignmentStudent] = useState(null);
  const [courseDropRequests, setCourseDropRequests] = useState({});
  const [dropRequestError, setDropRequestError] = useState('');
  const [dropCourse, setDropCourse] = useState(null);
  const [dropReason, setDropReason] = useState('');
  const [dropSubmitting, setDropSubmitting] = useState(false);
  const [dropError, setDropError] = useState('');
  const [dropNotice, setDropNotice] = useState('');
  const [dropToast, setDropToast] = useState(null);
  const dismissDropToast = useCallback(() => setDropToast(null), []);

  useEffect(() => {
    if (!studentId) return;

    let cancelled = false;
    viewStudentSchedule(studentId)
      .then(async data => {
        if (cancelled) return;
        setSchedule(data);
        setAssignmentStudent(null);
        setError(null);
        if (selfSchedule && user?.role === 'Advising Student') {
          try {
            const result = await getMyCourseDropRequests();
            if (!cancelled) {
              const requests = {};
              for (const request of result.requests || []) {
                if (!(request.courseId in requests)) requests[request.courseId] = request.status;
              }
              setCourseDropRequests(requests);
              const latestDecision = result.requests?.find(request => ['Approved', 'Rejected'].includes(request.status));
              if (latestDecision) setDropToast(createCourseDropToast(latestDecision.status));
              setDropRequestError('');
            }
          } catch (requestError) {
            if (!cancelled) setDropRequestError(requestError.response?.data?.message || 'Drop request status could not be loaded.');
          }
        } else {
          setCourseDropRequests({});
        }
      })
      .catch(async err => {
        if (cancelled) return;
        if (id && user?.role === 'Coordinator' && err.response?.status === 404) {
          try {
            const { student } = await getStudentDetail(id);
            if (!cancelled && student.studentType === 'Normal Student') {
              setSchedule(null);
              setError(null);
              setAssignmentStudent(student);
              return;
            }
          } catch { /* Preserve the original schedule error if student details are unavailable. */ }
        }
        if (!cancelled) setError(err.response?.data?.message || 'Failed to load');
      });
    return () => { cancelled = true; };
  }, [studentId, id, user?.role, navigate, selfSchedule]);

  useEffect(() => {
    if (!selfSchedule || user?.role !== 'Advising Student'
      || !Object.values(courseDropRequests).includes('Pending')) return undefined;

    let active = true;
    let checking = false;
    const refreshDropRequests = async () => {
      if (checking) return;
      checking = true;
      try {
        const result = await getMyCourseDropRequests();
        if (!active) return;
        const requests = {};
        for (const request of result.requests || []) {
          if (!(request.courseId in requests)) requests[request.courseId] = request.status;
        }
        const decidedRequest = result.requests?.find(request =>
          courseDropRequests[request.courseId] === 'Pending' && ['Approved', 'Rejected'].includes(request.status));
        const updatedSchedule = decidedRequest ? await viewStudentSchedule(studentId) : null;
        if (!active) return;
        setCourseDropRequests(previous => {
          const unchanged = Object.keys(previous).length === Object.keys(requests).length
            && Object.entries(requests).every(([courseId, status]) => previous[courseId] === status);
          return unchanged ? previous : requests;
        });
        setDropRequestError('');
        if (updatedSchedule) {
          setSchedule(updatedSchedule);
          setDropToast(createCourseDropToast(decidedRequest.status));
        }
      } catch (requestError) {
        if (active) setDropRequestError(requestError.response?.data?.message || 'Your updated schedule could not be loaded.');
      } finally {
        checking = false;
      }
    };
    const timer = window.setInterval(refreshDropRequests, 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [courseDropRequests, selfSchedule, user?.role, studentId]);

  const canRequestCourseDrop = selfSchedule && user?.role === 'Advising Student'
    && schedule?.status === 'Ready for Student Review';
  const closeDropModal = () => {
    if (dropSubmitting) return;
    setDropCourse(null);
    setDropReason('');
    setDropError('');
  };
  const submitDropRequest = async event => {
    event.preventDefault();
    if (!dropCourse || !dropReason.trim() || dropSubmitting) return;
    setDropSubmitting(true);
    setDropError('');
    try {
      const result = await submitCourseDropRequest({
        courseId: String(dropCourse.course?._id ?? dropCourse.course),
        termId: String(schedule.term?._id ?? schedule.term),
        reason: dropReason.trim(),
      });
      const request = result.request;
      if (request?.course?.id) setCourseDropRequests(previous => ({ ...previous, [request.course.id]: request.status }));
      setDropNotice('Drop request submitted');
      setDropCourse(null);
      setDropReason('');
    } catch (requestError) {
      setDropError(requestError.response?.data?.message || 'The drop request could not be submitted. Please try again.');
    } finally {
      setDropSubmitting(false);
    }
  };
  const header = (
    <>{selfSchedule && <>
      <h1 className="sr-only">My academic schedule</h1>
      <div className="normal-schedule-actions portal-page-actions" role="group" aria-label="Schedule actions">
        <PrintScheduleButton showUnavailableReason={false} showInlineError={false} onFeedback={setExportError} canExport={schedule?.status === 'Processed' && !error} />
        <ScheduleCalendarActions />
      </div>
    </>}
      {selfSchedule && user?.role === 'Advising Student' && schedule && !error && schedule.status !== 'Processed' && (
        <p className="schedule-export-unavailable">Your schedule is {schedule.status}. Downloading and printing are available only after it is processed.</p>
      )}
      {selfSchedule && !error && exportError && <p className="form-error" role="alert">{exportError}</p>}
      {selfSchedule && dropNotice && <p className="drop-request-notice" role="status"><CircleCheck size={18} aria-hidden="true" />{dropNotice}</p>}
      {selfSchedule && dropRequestError && <p className="form-error" role="alert">{dropRequestError}</p>}
    </>
  );
  if (assignmentStudent && !schedule) return <div className={`page-container ed-schedule-page${id ? ' ed-schedule-page--student-record' : ''}`}>{header}
    <PortalState title="No schedule assigned" description="Assign a published schedule template to give this student a schedule for the current term."
      actionLabel="Go to Schedule Templates" actionClassName="primary" onAction={() => navigate('/coordinator/schedule-templates', { state: { assignmentStudent, returnTo: `/coordinator/students/${id}` } })} />
  </div>;
  if (error) return <div className={`page-container ed-schedule-page${id ? ' ed-schedule-page--student-record' : ''}`}>{header}<PortalState tone="error" title="Schedule could not be loaded" description={error} /></div>;
  if (!schedule) return <PortalState tone="loading" title="Loading schedule" />;

  return (
    <div className={`page-container ed-schedule-page${id ? ' ed-schedule-page--student-record' : ''}`}>
      {dropToast && <SuccessNotice key={dropToast.id} variant={dropToast.variant} title={dropToast.title} message={dropToast.message} onDone={dismissDropToast} />}
      {header}
      <p className="ed-schedule-group">Group: {schedule.studyGroup || 'See meeting details'}{schedule.tutorialNumber && ` · Tutorial/Lab: ${schedule.tutorialNumber}`}</p>
      <div id="schedule-timetable" style={{ marginTop: id ? '16px' : '24px' }}>
        <TimetableGrid
          slots={schedule.assignedSlots}
          showCourseName
          fallbackTutorialNumber={schedule.tutorialNumber}
          showDaysOff={['Processed', 'Ready for Student Review'].includes(schedule.status)}
          canRequestCourseDrop={canRequestCourseDrop}
          courseDropRequests={courseDropRequests}
          onRequestCourseDrop={slot => { setDropCourse(slot); setDropError(''); setDropNotice(''); }}
        />
      </div>
      {dropCourse && <Modal title="Request course drop" subtitle={`${dropCourse.courseCode || dropCourse.course?.code || 'Course'} · ${dropCourse.courseName || dropCourse.course?.name || ''}`}
        onClose={closeDropModal} busy={dropSubmitting}>
        <form className="course-drop-modal" onSubmit={submitDropRequest}>
          <p className="course-drop-warning"><AlertTriangle size={18} aria-hidden="true" /><span>Submitting this request does not remove the course from your schedule. Your advisor must review it first.</span></p>
          <label htmlFor="course-drop-reason">Reason <span aria-hidden="true">*</span>
            <textarea id="course-drop-reason" required maxLength={2000} rows={5} value={dropReason}
              onChange={event => setDropReason(event.target.value)} placeholder="Explain why you are requesting to drop this course." />
          </label>
          {dropError && <p className="form-error" role="alert">{dropError}</p>}
          <div className="modal-actions">
            <button type="button" className="secondary" disabled={dropSubmitting} onClick={closeDropModal}><X size={16} aria-hidden="true" />Cancel</button>
            <button type="submit" className="course-drop-submit" disabled={dropSubmitting || !dropReason.trim()}><Send size={16} aria-hidden="true" />{dropSubmitting ? 'Submitting…' : 'Submit request'}</button>
          </div>
        </form>
      </Modal>}
    </div>
  );
};

export default StudentSchedulePage;
