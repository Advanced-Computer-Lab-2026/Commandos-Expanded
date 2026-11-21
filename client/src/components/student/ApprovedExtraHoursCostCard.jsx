import TableDetailRow from '../layout/TableDetailRow';
import { formatMoney } from "../../utils/presentation";
import { CheckCircle2, CreditCard } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import StatusBadge from '../layout/StatusBadge';
import ConfirmInstallmentDialog from './ConfirmInstallmentDialog';

const ApprovedExtraHoursCostCard = ({ request, onSettle, busy = false }) => {
  const [confirmDefer, setConfirmDefer] = useState(false);
  if (!request || request.coordinatorDecision !== 'Approved') return null;

  const canSettle = request.settlementStatus === 'Awaiting Payment Choice';
  const settled = ['Paid', 'Deferred to Next Installment'].includes(request.settlementStatus);

  return (
    <article className="approved-extra-hours-card">
      <header className="approved-extra-hours-header">
        <span className="approved-extra-hours-icon"><CheckCircle2 size={20} /></span>
        <div className="approved-extra-hours-title">
          <h3>Approved extra-hours request</h3>
          <p>{request.totalRequestedHours} additional credit hours approved by your Coordinator</p>
        </div>
        <StatusBadge>{request.settlementStatus || 'Awaiting Payment Choice'}</StatusBadge>
      </header>

      <div className="approved-extra-hours-table-wrap">
        <table className="approved-extra-hours-table">
          <thead>
            <tr><th>Course</th><th>Hours</th><th>Price per hour</th><th>Subtotal</th></tr>
          </thead>
          <tbody>
            {(request.requestedCourses || []).map((course, index) => (
              <TableDetailRow key={course.course?._id || course.courseCode || index}>
                <td>
                  <strong>{course.courseCode || 'Course'}</strong>
                  {course.courseName && <small>{course.courseName}</small>}
                  {course.isRepeated && <span className="approved-extra-hours-repeat">Repeated course</span>}
                </td>
                <td>{course.creditHours ?? 0}h<small>{course.extraCreditHours ?? course.creditHours ?? 0} billable hours</small></td>
                <td>{formatMoney(course.pricePerHour ?? 0)}</td>
                <td><strong>{formatMoney(course.subtotal ?? 0)}</strong></td>
              </TableDetailRow>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan="3">Total cost</td><td>{formatMoney(request.totalCost || 0)}</td></tr>
          </tfoot>
        </table>
      </div>

      {canSettle ? (
        <footer className="approved-extra-hours-actions">
          <span><CreditCard size={16} /> Choose how you’d like to settle this approved charge.</span>
          <div>
            <button type="button" className="approved-extra-hours-pay" onClick={() => onSettle('Wallet')} disabled={busy}>
              {busy ? 'Processing…' : 'Pay with wallet'}
            </button>
            <button type="button" className="approved-extra-hours-defer" onClick={() => setConfirmDefer(true)} disabled={busy}>
              Defer to next installment
            </button>
          </div>
        </footer>
      ) : (
        <p className={`approved-extra-hours-confirmation${settled ? '' : ' is-unsettled'}`}>
          {settled && <CheckCircle2 size={16} aria-hidden="true" />}
          <span>{request.settlementStatus || 'Awaiting Payment Choice'}</span>
          {!settled && <Link to="/student/extra-hours-payment">View payment status</Link>}
        </p>
      )}
      {confirmDefer && <ConfirmInstallmentDialog amount={request.totalCost} busy={busy} onCancel={() => setConfirmDefer(false)} onConfirm={() => { setConfirmDefer(false); onSettle('Deferred Installment'); }} />}
    </article>
  );
};

export default ApprovedExtraHoursCostCard;
