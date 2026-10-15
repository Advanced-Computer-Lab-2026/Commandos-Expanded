import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../context/authSession';
import ResourceState from '../../components/admin/ResourceState';
import { useAdvisingResource } from '../../components/advising/useAdvisingResource';
import TranscriptPanel from '../../components/advising/TranscriptPanel';
import StudentPreferencesPanel from '../../components/advising/StudentPreferencesPanel';
import MandatoryCoursesPanel from '../../components/advising/MandatoryCoursesPanel';
import DraftContext from '../../components/advising/DraftContext';
import '../../components/advising/advising.css';

export function StudentAdvisingInformation({ studentId }) {
  const { user } = useAuth();
  if (!['Advisor', 'Coordinator'].includes(user.role)) return null;
  return <div className="advising-content"><TermContext key={studentId} studentId={studentId} />{['Advisor', 'Coordinator'].includes(user.role) && <TranscriptPanel key={`transcript:${studentId}`} studentId={studentId} />}</div>;
}
function TermContext({ studentId }) {
  const { user } = useAuth();
  const canViewAdvisingRecords = ['Advisor', 'Coordinator'].includes(user.role);
  const resource = useAdvisingResource('/advising/terms');
  const [selection, setSelection] = useState('');
  const terms = resource.data?.terms ?? [];
  const current = terms.filter(item => item.isCurrent);
  const termId = terms.some(item => item._id === selection) ? selection : current.length === 1 ? current[0]._id : terms[0]?._id;
  return <>
    <ResourceState {...resource} retry={resource.reload} />
    {resource.data && (!terms.length ? <section className="data-card"><p>No academic terms are configured. The coordinator must configure a term before preferences or mandatory removals can be inspected.</p></section> : <>
      <section className="data-card"><label>Academic term for advising<select value={termId} onChange={event => setSelection(event.target.value)}>{terms.map(item => <option key={item._id} value={item._id}>{item.name} · {item.academicYear}{item.isCurrent ? ' (current)' : ''}</option>)}</select></label></section>
      {canViewAdvisingRecords && <MandatoryCoursesPanel studentId={studentId} termId={termId} />}
      {canViewAdvisingRecords && <DraftContext studentId={studentId} termId={termId} />}
      {canViewAdvisingRecords && <StudentPreferencesPanel key={`${studentId}:${termId}`} studentId={studentId} termId={termId} />}
    </>)}
  </>;
}

export default function AdvisingStudentDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const base = user.role === 'Coordinator' ? '/coordinator' : '/advisor';
  const resource = useAdvisingResource(`/advising/students/${encodeURIComponent(id)}`);
  const student = resource.data?.student;
  return <div className="advising-content student-details">
    <Link className="secondary page-return" to={`${base}/advising-students`}>Back to advising students</Link>
    <ResourceState {...resource} retry={resource.reload} />
    {student && <>
      <div className="page-heading"><div><p className="eyebrow">STUDENT ADVISING DETAILS</p><h1>{student.fullName}</h1><p>{student.studentId || 'Student ID not recorded'} · {student.email}</p></div></div>
      <nav className="page-actions" aria-label="Student records">
      <Link className="secondary" to={`${base}/students/${id}/schedule`}>View student schedule</Link>
      <Link className="secondary" to={`${base}/students/${id}/history`}>View academic history</Link>
      <Link className="secondary" to={`${base}/students/${id}/transcript`}>View transcript</Link>
      </nav>
      <section className="data-card"><dl className="detail-grid">
        {Object.entries({ Major: student.major, Faculty: student.faculty, Semester: student.currentSemester, GPA: student.gpa,
          'Academic standing': student.academicStanding, 'Assigned advisor': student.assignedAdvisor?.fullName,
          'Study group': student.studyGroup, 'Workflow status': student.workflowStatus, 'Blocking step': student.blockingStep,
          'Credit hour allowance': student.creditHourAllowance, 'Bachelor project eligible': student.bachelorProjectEligibility ? 'Yes' : 'No',
          'Advising reasons': student.advisingReasons?.join(', ') || 'None recorded', 'Completed results': student.completedCoursesCount,
          'Failed courses': student.failedCoursesCount }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? 'Not recorded'}</dd></div>)}
      </dl></section>
      <TermContext key={id} studentId={id} />
    </>}
  </div>;
}
