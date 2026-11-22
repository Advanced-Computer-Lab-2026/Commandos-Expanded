import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../context/authSession';
import { viewStudentSchedule } from '../../api/viewStudentScheduleApi';
import { getStudentDetail } from '../../api/studentDetailApi';
import TimetableGrid from '../../components/schedule/TimetableGrid';
import PageHeader from '../../components/layout/PageHeader';
import StudentRecordReturnLink from '../../components/layout/StudentRecordReturnLink';
import RefreshButton from '../../components/layout/RefreshButton';
import PortalState from '../../components/layout/PortalState';
import PrintScheduleButton from '../../components/student/PrintScheduleButton';
import './studentSchedules.css';

const StudentSchedulePage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { id } = useParams();
  const studentId = id || user?._id;
  const [schedule, setSchedule] = useState(null);
  const [error, setError] = useState(null);
  const [exportError, setExportError] = useState('');
  const [assignmentStudent, setAssignmentStudent] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!studentId) return;

    let cancelled = false;
    viewStudentSchedule(studentId)
      .then(data => { if (!cancelled) { setSchedule(data); setAssignmentStudent(null); setError(null); } })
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
  }, [studentId, id, user?.role, navigate, reloadKey]);

  const base = user?.role === 'Administrator' ? '/admin' : user?.role === 'Advisor' ? '/advisor' : '/coordinator';
  const selfSchedule = !id && ['Normal Student', 'Advising Student'].includes(user?.role);
  const unavailableReason = error || (schedule ? `Your schedule is ${schedule.status}. Downloading and printing are available only after it is processed.` : 'No processed schedule is available to download or print.');
  const header = (
    <><PageHeader eyebrow="ACADEMIC SCHEDULE" title={id ? 'Student academic schedule' : 'My academic schedule'}
        description="Registered courses and time slots for the current term."
        back={id && <StudentRecordReturnLink to={`${base}/${user?.role === 'Advisor' ? 'advising-students' : 'students'}/${id}`} />}
        actions={<>
          {!id && ['Normal Student', 'Advising Student'].includes(user?.role)
            ? <PrintScheduleButton showUnavailableReason={false} showInlineError={false} onFeedback={setExportError} canExport={schedule?.status === 'Processed' && !error} />
            : <RefreshButton onClick={() => setReloadKey(key => key + 1)} />}
        </>} />
      {selfSchedule && user?.role === 'Advising Student' && (schedule?.status !== 'Processed' || error) && <p className="schedule-export-unavailable">{unavailableReason}</p>}
      {selfSchedule && exportError && <p className="form-error" role="alert">{exportError}</p>}
    </>
  );
  if (assignmentStudent && !schedule) return <div className="page-container ed-schedule-page">{header}
    <PortalState title="No schedule assigned" description="Assign a published schedule template to give this student a schedule for the current term."
      actionLabel="Go to Schedule Templates" actionClassName="primary" onAction={() => navigate('/coordinator/schedule-templates', { state: { assignmentStudent, returnTo: `/coordinator/students/${id}` } })} />
  </div>;
  if (error) return <div className="page-container ed-schedule-page">{header}<PortalState tone="error" title="Schedule could not be loaded" description={error} /></div>;
  if (!schedule) return <PortalState tone="loading" title="Loading schedule" />;

  return (
    <div className="page-container ed-schedule-page">
      {header}
      <p className="ed-schedule-group">Group: {schedule.studyGroup || 'See meeting details'}{schedule.tutorialNumber && ` · Tutorial/Lab: ${schedule.tutorialNumber}`}</p>
      <div id="schedule-timetable" style={{ marginTop: '24px' }}>
        <TimetableGrid
          slots={schedule.assignedSlots}
          showCourseName
          showDaysOff={['Processed', 'Ready for Student Review'].includes(schedule.status)}
        />
      </div>
    </div>
  );
};

export default StudentSchedulePage;
