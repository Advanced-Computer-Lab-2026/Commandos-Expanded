import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import GraduationStudentSelect from '../../components/advisor/GraduationStudentSelect';
import PortalState from '../../components/layout/PortalState';
import RequestExitExamModal from './RequestExitExamModal';
import '../../components/advising/advising.css';
import Modal from '../../components/admin/Modal';

export default function AdvisorExitExamPage() {
  const [params, setParams] = useSearchParams();
  const studentId = params.get('student') || '';
  const [selected, setSelected] = useState(null), [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
  const [requestOpen, setRequestOpen] = useState(false);
  return <div className="advising-content advisor-exit-exam-page">
    <div className="page-heading"><div><h1>Exit-exam request</h1><p>Check a student's eligibility, request an exit exam, and track the Coordinator's response.</p></div></div>
    {notice && <p className="success-message" role="status">{notice}</p>}
    <section className="plan-context" aria-label="Select student for exit-exam request">
      <GraduationStudentSelect value={studentId} student={selected?._id === studentId ? selected : null} disabled={busy}
        onChange={student => { setSelected(student); setNotice(''); setParams(student ? { student: student._id } : {}, { replace: true }); }} />
      <p className="muted">Search by student name, ID or email.</p>
    </section>
    {studentId ? <><button type="button" className="primary" onClick={() => setRequestOpen(true)}>Review eligibility & request exam</button>{requestOpen && <Modal title="Exit-exam eligibility & request" busy={busy} onClose={() => setRequestOpen(false)}><div className="modal-body"><RequestExitExamModal key={studentId} inline studentId={studentId} onBusyChange={setBusy}
      onSuccess={() => { setNotice('Exit-exam request submitted successfully.'); setRequestOpen(false); }} /></div></Modal>}</>
      : <PortalState title="Select a student" description="Eligibility and request history will appear here after you select an advising student." />}
  </div>;
}
