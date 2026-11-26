import PortalState from '../layout/PortalState';
import { formatDateTime } from '../../utils/presentation';
import { useId, useState } from 'react';
import Modal from '../admin/Modal';

const seasons = ['Winter', 'Spring', 'Summer'];
export default function SubmittedPlanModal({ plan, onClose, showResponse = false, onReview }) {
  const [season, setSeason] = useState('Winter');
  const tabId = useId();
  const terms = (plan.termsPlan || []).filter(term => term.termSeason === season);
  const exams = (plan.termsPlan || []).flatMap(term => term.courses || []).filter(item => item.isExitExam);
  return <Modal hideHeadingText title="Graduation Plan" subtitle={plan.student?.fullName || 'Student'} onClose={onClose}>
    <div className="submitted-plan-modal">
      <div className="graduation-plan-tabs" role="tablist" aria-label="Plan semesters" onKeyDown={event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const index = seasons.indexOf(season);
        const next = seasons[event.key === 'Home' ? 0 : event.key === 'End' ? 2 : (index + (event.key === 'ArrowRight' ? 1 : 2)) % 3];
        setSeason(next); document.getElementById(`${tabId}-${next}-tab`)?.focus();
      }}>
        {seasons.map(value => <button key={value} type="button" role="tab" id={`${tabId}-${value}-tab`} aria-controls={`${tabId}-panel`} aria-selected={season === value} tabIndex={season === value ? 0 : -1} onClick={() => setSeason(value)}>{value}</button>)}
      </div>
      {plan.snapshotUnavailable && <p>The earlier submission details were not recorded. The advisor’s current private draft remains private.</p>}
      <section role="tabpanel" id={`${tabId}-panel`} aria-labelledby={`${tabId}-${season}-tab`}>
        {terms.some(term => term.courses?.some(item => !item.isExitExam)) ? terms.filter(term => term.courses?.some(item => !item.isExitExam)).map((term, index) => <div key={`${term.academicYear}-${index}`}>
          <h3>{term.termSeason} {term.academicYear}</h3>
          <div className="table-scroll"><table><thead><tr><th>Course code</th><th>Course name</th><th>Credit hours</th></tr></thead>
            <tbody>{term.courses.filter(item => !item.isExitExam).map((item, i) => <tr key={item.courseCode || i}>
              <td>{item.courseCode || item.course?.code || 'Not recorded'}</td>
              <td>{item.courseName || item.course?.name || 'Not recorded'}</td>
              <td>{item.creditHours ?? item.course?.creditHours ?? 'Not recorded'}</td>
            </tr>)}</tbody></table></div>
        </div>) : <PortalState compact title={`No courses planned for ${season}`} />}
      </section>
      {!!exams.length && <section aria-label="Approved exit exams"><h3>Approved exit exams</h3><p>No semester placement required.</p><ul>{exams.map((item, index) => <li key={index}>{item.courseCode || item.course?.code} · {item.courseName || item.course?.name || 'Course name not recorded'} · {item.creditHours ?? item.course?.creditHours ?? 'Not recorded'} credit hours</li>)}</ul></section>}
      {showResponse && <section className="submitted-plan-response" aria-label="Coordinator response">
        <h3>Coordinator response</h3>
        <p><strong>{plan.status === 'Submitted' ? 'Awaiting review' : plan.status}</strong></p>
        <p>{plan.coordinatorNote || (plan.status === 'Submitted' ? 'This plan is awaiting the Coordinator decision.' : 'No response note recorded.')}</p>
        {(plan.reviewedBy || plan.reviewedAt) && <p>{plan.reviewedBy?.fullName || 'Coordinator'}{plan.reviewedAt ? ` · ${formatDateTime(plan.reviewedAt)}` : ''}</p>}
        {plan.status === 'Submitted' && onReview && <button type="button" className="primary" onClick={onReview}>Review plan</button>}
      </section>}
    </div>
  </Modal>;
}
