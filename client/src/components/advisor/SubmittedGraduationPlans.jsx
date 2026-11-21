import StatusBadge from '../layout/StatusBadge';
import PortalState from '../layout/PortalState';
import { formatDateTime } from '../../utils/presentation';
import { Fragment, useState } from 'react';
import { openTableRow } from '../../utils/tableRowAction';

export default function SubmittedGraduationPlans({ resource }) {
  const [expandedId, setExpandedId] = useState(null);
  const plans = resource.data?.plans || [];
  const togglePlan = id => setExpandedId(current => current === id ? null : id);
  return <section className="submitted-plans-section" aria-labelledby="submitted-graduation-plans-heading">
    <div className="portal-section-heading">
      <div><h2 id="submitted-graduation-plans-heading">My submitted plans</h2><p>Track Coordinator decisions and review the plans you submitted.</p></div>

    </div>
    {resource.loading ? <PortalState tone="loading" title="Loading submitted plans" />
      : resource.error ? <PortalState tone="error" title="Submitted plans could not be loaded" description={resource.error} actionLabel="Try again" onAction={resource.reload} />
        : !plans.length ? <PortalState title="No submitted plans yet" description="Plans appear here after you submit a private draft to the Coordinator." />
          : <div className="table-scroll"><table className="submitted-plans-table">
            <caption className="sr-only">Your submitted graduation plans and Coordinator decisions</caption>
            <thead><tr><th scope="col">Student</th><th scope="col">Submitted</th><th scope="col">Status</th><th scope="col">Coordinator feedback</th></tr></thead>
            <tbody>{plans.map(plan => <Fragment key={plan._id}><tr className="table-row-openable" onClick={event => openTableRow(event, () => togglePlan(plan._id))}>
              <td><button type="button" className="text-button table-primary-action" aria-expanded={expandedId === plan._id} aria-label={`${expandedId === plan._id ? 'Hide' : 'View'} submitted plan for ${plan.student?.fullName || 'student'}`} onClick={() => togglePlan(plan._id)}>{plan.student?.fullName || 'Student unavailable'}</button><span className="cell-subtitle">{plan.student?.studentId || 'ID not recorded'}</span></td>
              <td>{formatDateTime(plan.submittedAt)}</td>
              <td><StatusBadge>{plan.status === 'Private Draft' && plan.coordinatorDecision === 'Rejected' ? 'Rejected' : plan.status}</StatusBadge>
                {plan.status === 'Private Draft' && <span className="cell-subtitle">Returned to private drafts for correction</span>}
              </td>
              <td>{plan.coordinatorNote || (plan.status === 'Submitted' ? 'Awaiting Coordinator review' : 'No note provided')}
                {plan.reviewedAt && <span className="cell-subtitle">Reviewed {formatDateTime(plan.reviewedAt)}</span>}
              </td>
            </tr>
            {expandedId === plan._id && <tr className="submitted-plan-expanded"><td colSpan={4}><div id={`submitted-plan-${plan._id}`} className="submitted-plan-details" role="region" aria-label={`Submitted plan for ${plan.student?.fullName || 'student'}`}>
                {(plan.termsPlan || []).flatMap(term => term.courses || []).filter(item => item.isExitExam).map((item, index) => <p key={`exam-${index}`}><strong>{item.courseCode} · Approved exit exam</strong><br />No semester placement required.</p>)}
                {(plan.termsPlan || []).map(term => ({ ...term, courses: (term.courses || []).filter(item => !item.isExitExam) })).filter(term => term.courses.length).map((term, index) => <div className="submitted-plan-term" key={`${term.academicYear}-${term.termSeason}-${index}`}>
                  <strong>{term.termSeason} {term.academicYear}</strong>
                  <ul>{(term.courses || []).map((item, courseIndex) => <li key={`${item.courseCode}-${courseIndex}`}>
                    {item.courseCode || item.course?.code || 'Course'}{Number.isFinite(item.creditHours) ? ` · ${item.creditHours} hours` : ''}{item.isExitExam ? ' · Exit exam' : ''}
                  </li>)}</ul>
                </div>)}
                {!plan.termsPlan?.length && <p>No term details recorded.</p>}
              </div></td></tr>}
            </Fragment>)}</tbody>
          </table></div>}
  </section>;
}
