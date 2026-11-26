import { Link } from 'react-router-dom';
import StudentRecordReturnLink from '../layout/StudentRecordReturnLink';
import BachelorProjectSelectModal from './BachelorProjectSelectModal';

export default function ScheduleCourseSelectionView({ student, studentId, profilePath, draftPath = `${profilePath}/draft`, state, onDraftChanged, projectSetup = false }) {
  return <div className="student-details student-record-page schedule-course-selection-page">
    <StudentRecordReturnLink to={profilePath} state={state} />
    <header><h1>{projectSetup ? 'Bachelor Project' : 'Select Schedule Courses'}</h1><p>{student.fullName} · ID {student.studentId || '—'}</p></header>
    {projectSetup && <Link className="secondary" to={`${draftPath}?step=other`} state={{ returnTo: profilePath }}>Back to non-mandatory courses</Link>}
    <BachelorProjectSelectModal key={`${studentId}:${projectSetup}`} studentId={studentId} onDraftChanged={onDraftChanged}
      initialTab={projectSetup ? 'project' : 'registered'} />
  </div>;
}
