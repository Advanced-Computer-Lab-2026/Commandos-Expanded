import { useContext } from 'react';
import { AuthContext } from '../../context/authSession';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import './studentRecordReturnLink.css';

export default function StudentRecordReturnLink({ to, state }) {
  const auth = useContext(AuthContext);
  if (['Administrator', 'Coordinator', 'Advisor', 'Advising Student'].includes(auth?.user?.role)) return null;
  return <div className="student-record-return-bar">
    <Link className="student-record-return-link" to={to} state={state}>
      <ArrowLeft size={16} aria-hidden="true" />Return to student record
    </Link>
  </div>;
}
