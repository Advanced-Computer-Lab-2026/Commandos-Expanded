import { useParams } from 'react-router-dom';
import TranscriptPanel from '../../components/advising/TranscriptPanel';

export default function TranscriptPage() {
  const { studentId } = useParams();
  return (
    <div className="advising-content">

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
