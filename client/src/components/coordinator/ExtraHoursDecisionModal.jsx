import PortalState from '../layout/PortalState';
import { useId, useState } from 'react';
import { formatMoney, formatDateTime } from '../../utils/presentation';
import StatusBadge from '../layout/StatusBadge';
import ExtraHoursHistory from '../advising/ExtraHoursHistory';

const informationTabs = [['courses', 'Courses & charges'], ['eligibility', 'Eligibility checks']];

export default function ExtraHoursDecisionModal({ request, onDecide, initialTab = 'courses' }) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [decision, setDecision] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const tabId = useId();
  const courses = request.requestedCourses ?? [];
  const eligibility = request.eligibility;
  const checks = eligibility?.checks || [];
  const blockingChecks = checks.filter(check => !check.passed);
  const passedChecks = checks.filter(check => check.passed);
  const canAdjudicate = request.coordinatorDecision === 'Pending';
  const settlementEvents = (request.history || []).filter(event => !['Request created', 'Coordinator decision'].includes(event.type));
  const tabs = [...informationTabs, ['decision', canAdjudicate ? 'Coordinator Decision' : 'Recorded Outcome']];
  const approvalBlocked = decision === 'Approved' && !eligibility?.eligible;
  async function submit(event) {
    event.preventDefault();
    if (loading) return;
    if (!decision || !note.trim()) { setError('Choose a decision and add a response note before submitting.'); return; }
    if (approvalBlocked) { setError('Approval is blocked by the eligibility checks. You can reject this request.'); return; }
    setLoading(true); setError('');
    try { await onDecide(request._id, { decision, note: note.trim() }); }
    catch (failure) { setError(failure.response?.data?.message || failure.message || 'Could not save the decision.'); }
    finally { setLoading(false); }
  }
  const decisionPanel = (
    <section className="eh-detail-decision" aria-label={canAdjudicate?'Coordinator decision':'Recorded decision details'}>
      {canAdjudicate?<form onSubmit={submit}>
        <div className="eh-decision-form-grid">
          <div><fieldset disabled={loading}><legend>Decision (required)</legend><label><input type="radio" name="decision" value="Approved" checked={decision==='Approved'} onChange={()=>setDecision('Approved')}/>Approve</label><label><input type="radio" name="decision" value="Rejected" checked={decision==='Rejected'} onChange={()=>setDecision('Rejected')}/>Reject</label></fieldset>

          </div>
          <div className="eh-response-field"><label htmlFor={`${tabId}-note`}>Response note (required)</label><textarea id={`${tabId}-note`} rows={3} maxLength={1000} required disabled={loading} value={note} onChange={event=>setNote(event.target.value)} placeholder="Explain your decision"/><small>{note.length}/1000</small></div>
        </div>
        {approvalBlocked&&<p className="form-error" role="alert">Approval is blocked. Review the eligibility checks.</p>}
        {error&&<p className="form-error" role="alert">{error}</p>}
        <footer className="eh-decision-save-bar"><p>Approval activates courses only after payment or confirmed deferral.</p><button type="submit" className="primary" disabled={loading||!decision||!note.trim()||approvalBlocked}>{loading?'Saving decision...':'Save decision'}</button></footer>
      </form>:<><div className="eh-recorded-response"><dl><div><dt>Reviewed by</dt><dd>{request.reviewedBy?.fullName || 'Not recorded'}</dd></div><div><dt>Reviewed on</dt><dd>{formatDateTime(request.reviewedAt)}</dd></div></dl><div><h3>Coordinator response note</h3><p className="eh-detail-note">{request.coordinatorResponseNote?.trim() || 'No response note was recorded.'}</p></div></div>
        {settlementEvents.length > 0 && <ExtraHoursHistory history={settlementEvents} />}
      </>}
    </section>
  );
  return <article className="eh-detail-page" aria-busy={loading}>
    <header className="eh-detail-heading"><div><h1>{request.student?.fullName || 'Unknown student'}</h1><p>Extra-hours request · Student ID {request.student?.studentId || 'Not recorded'}</p></div><StatusBadge>{canAdjudicate ? 'Pending review' : request.coordinatorDecision || 'Not reviewed'}</StatusBadge></header>
    <dl className="eh-detail-meta"><div><dt>Advisor</dt><dd>{request.advisor?.fullName || 'Unknown Advisor'}</dd></div><div><dt>Submitted (Cairo)</dt><dd>{formatDateTime(request.createdAt)}</dd></div><div><dt>Settlement</dt><dd>{request.settlementStatus || 'Not recorded'}</dd></div></dl>
    <dl className="eh-detail-totals" aria-label="Request totals">
      <div><dt>Requested extra hours</dt><dd>{request.totalRequestedHours ?? 0}</dd></div><div><dt>Total cost</dt><dd>{formatMoney(request.totalCost || 0)}</dd></div>
      <div><dt>Standard allowance</dt><dd>{eligibility?.standardAllowance ?? 'Not recorded'}</dd></div><div><dt>Registered hours used for quote</dt><dd>{eligibility?.plannedOrdinaryHours ?? request.plannedOrdinaryHours ?? 'Not set'}</dd></div>
      <div><dt>Other active requests</dt><dd>{eligibility?.reservedHours ?? 'Not recorded'}</dd></div><div><dt>Projected total / maximum</dt><dd>{eligibility ? `${eligibility.projectedTotalHours} / ${eligibility.maxAllowed}` : 'Not recorded'}</dd></div>
    </dl>
    <div className="eh-detail-main">
      <div className="financial-view-tabs" role="tablist" aria-label="Extra-hours request information" onKeyDown={event => {
        if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
        event.preventDefault();const index=tabs.findIndex(([key])=>key===activeTab);const next=tabs[event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:tabs.length-1))%tabs.length][0];setActiveTab(next);document.getElementById(`${tabId}-${next}-tab`)?.focus();
      }}>{tabs.map(([key,label])=><button type="button" role="tab" key={key} id={`${tabId}-${key}-tab`} aria-controls={`${tabId}-${key}-panel`} aria-selected={activeTab===key} tabIndex={activeTab===key?0:-1} onClick={()=>setActiveTab(key)}>{label}</button>)}</div>
      {tabs.map(([key,label])=><section role="tabpanel" key={key} hidden={activeTab!==key} id={`${tabId}-${key}-panel`} aria-labelledby={`${tabId}-${key}-tab`} className="eh-detail-panel">
        {key==='courses' && (courses.length ? <div className="table-scroll"><table className="eh-detail-courses"><caption className="sr-only">{label}</caption><thead><tr><th>Course code</th><th>Course name</th><th>Type</th><th>Credit hours</th><th>Extra credit hours</th><th>Rate / hour</th><th>Subtotal</th></tr></thead><tbody>{courses.map((course,index)=><tr key={course.course?._id || course.courseCode || index}><td>{course.courseCode || 'Not recorded'}</td><td>{course.courseName || 'Not recorded'}</td><td>{course.isRepeated?'Repeated':'New'}</td><td>{course.creditHours ?? 0}</td><td>{course.extraCreditHours ?? course.creditHours ?? 0}</td><td>{formatMoney(course.pricePerHour ?? 0)}</td><td>{formatMoney(course.subtotal ?? 0)}</td></tr>)}</tbody></table></div> : <PortalState compact title="No requested courses recorded" />)}
        {key==='eligibility' && <>{eligibility?<><p>Can graduate within one year: <strong>{eligibility.graduatingWithinYear?'Yes':'Not established'}</strong></p><p>{eligibility.graduationBasis}</p><section aria-label="Blocking eligibility checks"><h3>Blocking checks ({blockingChecks.length})</h3>{blockingChecks.length ? <ul className="eh-detail-checks">{blockingChecks.map(check => <li key={check.key} className="is-blocked"><strong>{check.label}</strong><p>{check.message}</p></li>)}</ul> : <PortalState compact title="No blocking checks" />}</section>
          {passedChecks.length > 0 && <details className="eh-passed-checks"><summary>Passed checks ({passedChecks.length})</summary><ul className="eh-detail-checks">{passedChecks.map(check => <li key={check.key} className="is-passed"><strong>{check.label}</strong><p>{check.message}</p></li>)}</ul></details>}
          {canAdjudicate&&<p>These checks are repeated when the decision is saved.</p>}</>:<PortalState compact title="No eligibility assessment recorded" />}</>}
        {key==='decision' && decisionPanel}
      </section>)}
    </div>

  </article>;
}
