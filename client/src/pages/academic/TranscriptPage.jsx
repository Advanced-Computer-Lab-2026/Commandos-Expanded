import { useParams } from 'react-router-dom';
import TranscriptPanel from '../../components/advising/TranscriptPanel';
import './transcript.css';

export default function TranscriptPage() {
  const { studentId } = useParams();
  return <div className="advising-content transcript-page">
    <TranscriptPanel key={studentId || 'me'} studentId={studentId} />
  </div>;
}
