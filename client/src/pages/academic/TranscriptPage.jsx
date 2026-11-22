import { useId } from 'react';
import { ReturnLink } from '../../components/layout/PageHeader';
import StudentRecordReturnLink from '../../components/layout/StudentRecordReturnLink';
import { useParams } from 'react-router-dom';
import { useAuth } from '../../context/authSession';
import TranscriptPanel from '../../components/advising/TranscriptPanel';

export default function TranscriptPage() {
  const downloadTargetId = useId();
  const { studentId } = useParams();
  const { user } = useAuth();
  const returnPath = studentId
    ? user.role === 'Coordinator' ? `/coordinator/students/${studentId}` : `/advisor/advising-students/${studentId}`
    : '/student/history';
  return (
    <div className="advising-content">
      {studentId ? <StudentRecordReturnLink to={returnPath} /> : user.role !== 'Advising Student' && <div className="action-bar"><ReturnLink to={returnPath}>Return to academic history</ReturnLink></div>}
      <div className="page-heading">
        <div>
          <p className="eyebrow">ACADEMIC RECORDS</p>
          <h1>{studentId ? 'Student transcript' : 'My transcript'}</h1>
          <p>Select an attended academic year and download its displayed results.</p>
        </div>
        <div className="portal-page-actions transcript-download-actions" id={downloadTargetId} />
      </div>
      <TranscriptPanel key={studentId || 'me'} studentId={studentId} downloadTargetId={downloadTargetId} />
    </div>
  );
}
