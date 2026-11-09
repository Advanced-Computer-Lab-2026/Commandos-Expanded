import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../context/authSession';
import TranscriptPanel from '../../components/advising/TranscriptPanel';

export default function TranscriptPage() {
  const { studentId } = useParams();
  const { user } = useAuth();
  const returnPath = studentId
    ? `${user.role === 'Coordinator' ? '/coordinator' : '/advisor'}/students/${studentId}`
    : '/student/history';
  return (
    <div className="advising-content">
      <div className="action-bar">
        <Link className="secondary" to={returnPath}>{studentId ? 'Back to view profile' : 'Back to academic history'}</Link>
      </div>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ACADEMIC RECORDS</p>
          <h1>{studentId ? 'Student transcript' : 'My transcript'}</h1>
          <p>Select an attended academic year and download its displayed results.</p>
        </div>
      </div>
      <TranscriptPanel key={studentId || 'me'} studentId={studentId} />
    </div>
  );
}
