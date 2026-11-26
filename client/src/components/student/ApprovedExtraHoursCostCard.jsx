import { formatMoney } from "../../utils/presentation";
import { CheckCircle2, CreditCard } from 'lucide-react';
import StatusBadge from '../layout/StatusBadge';

const ApprovedExtraHoursCostCard = ({ request, actions }) => {
  if (!request) return null;
  const approved = request.coordinatorDecision === 'Approved';

  return (
    <article className="approved-extra-hours-card">
      <header className="approved-extra-hours-header">
        <span className="approved-extra-hours-icon">{approved ? <CheckCircle2 size={20} /> : <CreditCard size={20} />}</span>
        <div className="approved-extra-hours-title">
          <h3>{approved ? 'Approved extra-hours request' : 'Extra-hours request'}</h3>
          <p>{request.term?.name || 'Academic term'} · {request.totalRequestedHours} additional credit hours{approved ? ' approved by your Coordinator' : ''}</p>
        </div>
        <StatusBadge>{approved ? request.settlementStatus || 'Awaiting Payment Choice' : request.coordinatorDecision}</StatusBadge>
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
                <td>{course.creditHours ?? 0}h<small>{course.extraCreditHours ?? course.creditHours ?? 0} extra credit hours</small></td>
                <td>{formatMoney(course.pricePerHour ?? 0)}</td>
                <td><strong>{formatMoney(course.subtotal ?? 0)}</strong></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan="3">Total cost</td><td>{formatMoney(request.totalCost || 0)}</td></tr>
          </tfoot>
        </table>
      </div>

      {actions && (
        <footer className="approved-extra-hours-actions">
          <span><CreditCard size={16} /> Choose how you’d like to settle this approved charge.</span>
          {actions}
        </footer>
      )}
    </article>
  );
};

export default ApprovedExtraHoursCostCard;
