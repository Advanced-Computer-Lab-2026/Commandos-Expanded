import React from 'react';
import { CheckCircle2, CreditCard } from 'lucide-react';

const ApprovedExtraHoursCostCard = ({ request, onSettle, busy = false }) => {
  if (!request || request.coordinatorDecision !== 'Approved') return null;

  const canSettle = request.settlementStatus === 'Awaiting Payment Choice';

  return (
    <article className="approved-extra-hours-card">
      <header className="approved-extra-hours-header">
        <span className="approved-extra-hours-icon"><CheckCircle2 size={20} /></span>
        <div className="approved-extra-hours-title">
          <h3>Approved extra-hours request</h3>
          <p>{request.totalRequestedHours} additional credit hours approved by your Coordinator</p>
        </div>
        <span className={`approved-extra-hours-status ${canSettle ? 'is-awaiting-payment' : 'is-settled'}`}>
          {request.settlementStatus || 'Approved'}
        </span>
      </header>

      <div className="approved-extra-hours-table-wrap">
        <table className="approved-extra-hours-table">
          <thead>
            <tr><th>Course</th><th>Hours</th><th>Price per hour</th><th>Subtotal</th></tr>
          </thead>
          <tbody>
            {(request.requestedCourses || []).map((course, index) => (
              <tr key={course.course?._id || course.courseCode || index}>
                <td>
                  <strong>{course.courseCode || 'Course'}</strong>
                  {course.courseName && <small>{course.courseName}</small>}
                  {course.isRepeated && <span className="approved-extra-hours-repeat">Repeated course</span>}
                </td>
                <td>{course.creditHours ?? 0}h</td>
                <td>{Number(course.pricePerHour ?? 0).toLocaleString()} EGP</td>
                <td><strong>{Number(course.subtotal ?? 0).toLocaleString()} EGP</strong></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan="3">Total cost</td><td>{Number(request.totalCost || 0).toLocaleString()} EGP</td></tr>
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
            <button type="button" className="approved-extra-hours-defer" onClick={() => onSettle('Deferred Installment')} disabled={busy}>
              Defer to next installment
            </button>
          </div>
        </footer>
      ) : (
        <p className="approved-extra-hours-confirmation"><CheckCircle2 size={16} /> {request.settlementStatus || 'This approved request has been settled.'}</p>
      )}
    </article>
  );
};

export default ApprovedExtraHoursCostCard;
