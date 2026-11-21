import StudentRecordReturnLink from '../layout/StudentRecordReturnLink';
import BachelorProjectSelectModal from './BachelorProjectSelectModal';

export default function ScheduleCourseSelectionView({ student, studentId, profilePath, state, onDraftChanged }) {
  return <div className="student-details student-record-page schedule-course-selection-page">
    <StudentRecordReturnLink to={profilePath} state={state} />
    <header><h1>Select Schedule Courses</h1><p>{student.fullName} · ID {student.studentId || '—'}</p></header>
    <BachelorProjectSelectModal key={studentId} studentId={studentId} onDraftChanged={onDraftChanged} />
  </div>;
}
