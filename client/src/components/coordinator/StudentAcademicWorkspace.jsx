import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/authSession';
import { useResource } from '../admin/adminHooks';
import { getStudentDetail } from '../../api/studentDetailApi';
import { getSubmittedPlans, getMySubmittedPlans } from '../../api/gradPlanGovernanceApi';
import StudentRecordSections from './StudentRecordSections';
import StudentSchedulePage from '../../pages/schedule/studentSchedules';
import AcademicHistoryPage from '../../pages/academic/AcademicHistoryPage';
import TranscriptPanel from '../advising/TranscriptPanel';
import AcceptedGradPlanPage from '../../pages/student/AcceptedGradPlanPage';
import SubmittedGraduationPlans from '../advisor/SubmittedGraduationPlans';
import PortalState from '../layout/PortalState';
import Modal from '../admin/Modal';
import NotificationBell from '../common/NotificationBell';
import StudentActivityPanel from './StudentActivityPanel';

function SchedulePanel({ studentId, setup }) {
  const [managing, setManaging] = useState(false);
  return <>
    {setup && <div className="student-record-subtabs"><button type="button" className="primary" onClick={() => setManaging(true)}>Manage courses & draft</button></div>}
    <StudentSchedulePage studentId={studentId} embedded />
    {managing && <Modal variant="workspace" title="Course selection & draft schedule" onClose={() => setManaging(false)}><div className="modal-body">{setup}</div></Modal>}
  </>;
}

const loadActivity = ({ studentId }) => getStudentDetail(studentId);
const loadPlans = ({ studentId, role }, signal) => (role === 'Advisor' ? getMySubmittedPlans(signal) : getSubmittedPlans({}, signal))
  .then(data => ({ ...data, plans: (data.plans || []).filter(plan => String(plan.student?._id || plan.student?.id || plan.student) === String(studentId)) }));

function ActivityPanel({ studentId }) {
  const resource = useResource(loadActivity, { studentId });
  if (resource.loading) return <PortalState tone="loading" title="Loading activity history" />;
  if (resource.error) return <PortalState tone="error" title="Activity could not be loaded" description={resource.error} actionLabel="Retry" onAction={resource.reload} />;
  const activity = resource.data?.student?.recentActivity || [];
  return <StudentActivityPanel items={activity} />;
}
function PlansPanel({ studentId, role }) {
  const resource = useResource(loadPlans, { studentId, role });
  return <SubmittedGraduationPlans resource={resource} />;
}
function AcademicPanel({ studentId, allowed }) {
  const [view, setView] = useState('history');
  if (!allowed) return <PortalState title="Academic record" description="Detailed advising history and transcripts are available to advising students and their authorized academic staff." />;
  return <><div className="student-record-subtabs" role="group" aria-label="Academic record view">
    <button type="button" className="secondary" aria-pressed={view === 'history'} onClick={() => setView('history')}>Academic history</button>
    <button type="button" className="secondary" aria-pressed={view === 'transcript'} onClick={() => setView('transcript')}>Transcript</button>
  </div>{view === 'history' ? <AcademicHistoryPage studentId={studentId} embedded /> : <TranscriptPanel studentId={studentId} />}</>;
}

// Consistent tabs across staff records and both student profiles. Each panel
// mounts on first selection and preserves its local drafts when switching.
export default function StudentAcademicWorkspace({ studentId, studentType, sections = [], overview }) {
  const { user } = useAuth();
  const advising = studentType === 'Advising Student';
  const staff = ['Advisor', 'Coordinator'].includes(user.role);
  const self = ['Normal Student', 'Advising Student'].includes(user.role);
  const schedule = sections.find(section => ['schedule', 'advising'].includes(section.id));
  const creditSections = sections.filter(section => ['overview', 'requests'].includes(section.id));
  const activity = sections.find(section => section.id === 'activity');
  return <StudentRecordSections sections={[
    { id: 'schedule', label: 'Schedule & Slots', content: <SchedulePanel studentId={studentId} setup={schedule?.content} /> },
    { id: 'credits', label: 'Credit Hours & Extra Requests', content: <>{overview}{creditSections.map(section => <div key={section.id}>{section.content}</div>)}{self && advising && <Link className="secondary" to="/student/extra-hours-payment">Manage extra-hours requests</Link>}</> },
    { id: 'academic', label: 'Academic History & Transcript', content: <AcademicPanel studentId={self ? undefined : studentId} allowed={advising && (staff || self)} /> },
    { id: 'graduation', label: 'Graduation Plan', content: advising && (staff || self) ? self ? <AcceptedGradPlanPage embedded /> : <PlansPanel studentId={studentId} role={user.role} /> : <PortalState title="Graduation plan" description="Advising graduation plans are available to advising students and their authorized academic staff." /> },
    { id: 'activity', label: 'Activity History', content: activity?.content || (!self ? <ActivityPanel studentId={studentId} /> : <NotificationBell fullPage />) },
  ]} />;
}
