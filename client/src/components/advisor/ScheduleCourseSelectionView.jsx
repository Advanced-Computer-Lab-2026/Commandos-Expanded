import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import BachelorProjectSelectModal from './BachelorProjectSelectModal';

export default function ScheduleCourseSelectionView({ student, studentId, profilePath, state, onDraftChanged }) {
  return <div className="student-details student-record-page schedule-course-selection-page">
    <div className="student-record-actions">
      <Link className="secondary student-record-back" to={profilePath} state={state}>
        <ArrowLeft size={16} aria-hidden="true" />Back to {student.fullName}
      </Link>
    </div>
    <header><h1>Select Schedule Courses</h1><p>{student.fullName} · ID {student.studentId || '—'}</p></header>
    <BachelorProjectSelectModal key={studentId} studentId={studentId} onDraftChanged={onDraftChanged} />
  </div>;
}
