import { formatMoney, formatDateTime } from '../../utils/presentation';
import { useAuth } from '../../context/authSession';
import StatusBadge from '../../components/layout/StatusBadge';
import { useEffect, useId, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock, Check, CircleUserRound, Copy, CreditCard, FileText, History, Hourglass, Undo2, Wallet } from 'lucide-react';
import { getFinancialRecord, reverseFinancialRecord } from '../../api/staffFinancialRecordsApi';
import './financialRecords.css';

const date = formatDateTime;
const amount = value => value == null ? '—' : formatMoney(value);

// Counts an amount up to its value once, so the headline figure settles in instead of just appearing.
function useCountUp(target, duration = 700) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!Number.isFinite(target)) return undefined;
    let frame;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      frame = requestAnimationFrame(() => setValue(target));
      return () => cancelAnimationFrame(frame);
    }
    const start = performance.now();
    const tick = now => {
      const progress = Math.min(1, (now - start) / duration);
      setValue(target * (1 - Math.pow(1 - progress, 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);
  return Number.isFinite(target) ? value : null;
}

function CopyValue({ value, label }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(String(value)); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* clipboard unavailable */ }
  }
  return <button type="button" className={`fr-copy${copied ? ' is-copied' : ''}`} onClick={copy} aria-label={copied ? `${label} copied` : `Copy ${label}`} title={copied ? 'Copied' : 'Copy'}>
    {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
  </button>;
}

function DetailCard({ icon: Icon, title, index, tone, className = '', children }) {
  return <section className={`fr-card fr-rise${tone ? ` fr-card--${tone}` : ''} ${className}`.trim()} style={{ '--i': index }}>
    <h2><span className="fr-card-icon"><Icon size={17} aria-hidden="true" /></span>{title}</h2>
    {children}
  </section>;
}

function DetailRows({ rows }) {
  return <dl className="fr-rows">{rows.map(([label, value, copy]) => <div key={label}>
    <dt>{label}</dt>
    <dd>{value ?? '—'}{copy && value && value !== '—' ? <CopyValue value={value} label={label} /> : null}</dd>
  </div>)}</dl>;
}

const detailTabs = [['payment', 'Payment'], ['request', 'Request'], ['student', 'Student'], ['courses', 'Requested Courses'], ['activity', 'Activity']];
function DetailPanel({ enabled, name, active, tabId, children }) {
  return enabled ? <div className="financial-tab-panel" role="tabpanel" id={`${tabId}-${name}-panel`} aria-labelledby={`${tabId}-${name}-tab`} hidden={active !== name}>{children}</div> : children;
}

export function FinancialRecordDetailsPage() {
  const { user } = useAuth();
  const usesDetailTabs = ['Administrator', 'Coordinator'].includes(user?.role);
  const [activeTab, setActiveTab] = useState('payment');
  const tabId = useId();
  const { id } = useParams();
  const { pathname, search } = useLocation();
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  const [success, setSuccess] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    getFinancialRecord(id, controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ id, data });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ id, error: error.response?.data?.message || 'Financial record could not be loaded.' });
    });
    return () => controller.abort();
  }, [id, revision]);
  const current = result?.id === id ? result : null;
  const record = current?.data;
  const animatedAmount = useCountUp(record?.amount == null ? NaN : Number(record.amount));
  const HeroIcon = /refund|revers/i.test(record?.recordType || '') ? Undo2 : /defer|install/i.test(record?.recordType || '') ? CalendarClock : Wallet;
  const courses = record?.request?.courses || [];
  const events = record ? [
    { title: `${record.recordType || 'Record'} recorded`, meta: date(record.date), detail: record.settlementOption },
    ...(record.reversal ? [{ title: `Reversed by ${record.reversal.by || 'staff'}`, meta: date(record.reversal.date), detail: record.reversal.reason, tone: 'alert' }] : []),
  ] : [];
  const reversalBlocked = record && !record.reversal && ['Completed', 'Deferred'].includes(record.status) && record.reversalAvailability?.blocked;
  const studentCard = record && <DetailCard icon={CircleUserRound} title="Student" index={1}>
    <DetailRows rows={[['Student', record.student?.name], ['Student ID', record.student?.studentId, true]]} />
  </DetailCard>;
  const paymentCard = record && <DetailCard icon={CreditCard} title="Payment" index={2}>
    <DetailRows rows={[['Settlement option', record.settlementOption], ['Payment method', record.paymentMethod], ['Transaction reference', record.transactionReference, true], ['Deferred-charge reference', record.deferredChargeReference, true], ['Installment', record.linkedInstallmentTerm], ['Date (Cairo)', date(record.date)]]} />
  </DetailCard>;
  const reversalControls = record && <>
              {success?.id === id && <p className="fr-success" role="status"><Check size={16} aria-hidden="true" /> {success.message}</p>}
              {record.reversalAvailability?.action
                ? <ReversalForm danger={usesDetailTabs} key={id} record={record} onSuccess={message => {
                  setSuccess({ id, message });
                  setResult(null);
                  setRevision(value => value + 1);
                }} />
                : reversalBlocked && <p className="financial-reversal">{record.reversalAvailability.blocked}</p>}
  </>;
  const requestCard = record && <DetailCard icon={FileText} title="Request" index={3}>
    <DetailRows rows={[['Request ID', record.requestId, true], ['Record ID', record.id, true], ['Request status', record.request?.status], ['Requested hours', record.request?.hours], ['Academic term', record.request?.term && `${record.request.term.name} (${record.request.term.academicYear})`]]} />
    {usesDetailTabs && <section className="fr-request-reversal" aria-label="Request cancellation and refund">
      <h3>Cancellation &amp; refund</h3>
      {reversalControls}
      {!(success?.id === id || record.reversalAvailability?.action || reversalBlocked) && <p>No cancellation or refund action is available for this record.</p>}
    </section>}
  </DetailCard>;
  const reversalCard = record?.reversal && <DetailCard icon={Undo2} title="Reversal" index={4} tone="alert">
    <DetailRows rows={[['Reversed by', record.reversal.by], ['Reversal date', date(record.reversal.date)], ['Reason', record.reversal.reason]]} />
  </DetailCard>;
  return <div className="financial-records fr-details">
    <div className="fr-head">
      <div><p className="eyebrow">EXTRA-HOURS FINANCES</p><h1>Financial record details</h1></div>
      <div className="portal-page-actions">
        <Link className="table-action-button" to={{ pathname: pathname.replace(/\/[^/]+\/?$/, ''), search }}><ArrowLeft size={15} aria-hidden="true" /> Back to financial records</Link>
      </div>
    </div>
    {!current ? <div className="resource-state" role="status"><span className="fr-spinner" aria-hidden="true" /> Loading record…</div>
      : current.error ? <div className="resource-state" role="alert">{current.error}<button type="button" className="secondary" onClick={() => setRevision(value => value + 1)}>Try again</button></div>
        : <>
          <section className="fr-hero fr-rise" style={{ '--i': 0 }} aria-label="Record summary">
            <span className="fr-hero-icon"><HeroIcon size={26} aria-hidden="true" /></span>
            <div className="fr-hero-main">
              <span className="fr-hero-type">{record.recordType}</span>
              <strong className="fr-hero-amount" aria-label={amount(record.amount)}>{animatedAmount == null ? '—' : formatMoney(animatedAmount)}</strong>
              <span className="fr-hero-student"><CircleUserRound size={15} aria-hidden="true" /> {record.student?.name || 'Unavailable'} · {record.student?.studentId || '—'}</span>
            </div>
            <div className="fr-hero-status"><StatusBadge>{record.status}</StatusBadge><small>{date(record.date)}</small></div>
          </section>

          {usesDetailTabs ? <>
            <div className="financial-view-tabs" role="tablist" aria-label="Financial record details" onKeyDown={event => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
              event.preventDefault();
              const currentIndex = detailTabs.findIndex(([name]) => name === activeTab);
              const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? detailTabs.length - 1 : (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + detailTabs.length) % detailTabs.length;
              const next = detailTabs[nextIndex][0];
              setActiveTab(next);
              document.getElementById(`${tabId}-${next}-tab`)?.focus();
            }}>
              {detailTabs.map(([name, label]) => <button type="button" role="tab" key={name} id={`${tabId}-${name}-tab`} aria-controls={`${tabId}-${name}-panel`} aria-selected={activeTab === name} tabIndex={activeTab === name ? 0 : -1} onClick={() => setActiveTab(name)}>{label}</button>)}
            </div>
            <DetailPanel enabled name="payment" active={activeTab} tabId={tabId}>{paymentCard}</DetailPanel>
            <DetailPanel enabled name="request" active={activeTab} tabId={tabId}>{requestCard}</DetailPanel>
            <DetailPanel enabled name="student" active={activeTab} tabId={tabId}>{studentCard}</DetailPanel>
          </> : <>
          <div className="fr-columns">
            <div className="fr-column">
              {paymentCard}
              {record.reversal ? studentCard : null}
            </div>
            <div className="fr-column">
              {requestCard}
              {record.reversal ? reversalCard : studentCard}
            </div>
          </div>

          </>}
          <DetailPanel enabled={usesDetailTabs} name="courses" active={activeTab} tabId={tabId}>
          {courses.length > 0 && <DetailCard icon={Hourglass} title="Requested courses" index={5} className="fr-card--wide">
            <ul className="fr-courses">{courses.map((course, index) => <li key={`${course.courseCode}-${index}`}>
              <span className="fr-course-code">{course.courseCode}</span>
              <span className="fr-course-name">{course.courseName}</span>
              <span className="fr-course-hours">{course.creditHours} course hours · {course.extraCreditHours ?? course.creditHours} billable</span>
              <strong>{amount(course.subtotal)}</strong>
            </li>)}</ul>
          </DetailCard>}

          {usesDetailTabs && !courses.length && <DetailCard icon={Hourglass} title="Requested courses" index={5}><p>No requested courses are recorded for this request.</p></DetailCard>}
          </DetailPanel>
          <DetailPanel enabled={usesDetailTabs} name="activity" active={activeTab} tabId={tabId}>
          {usesDetailTabs && reversalCard}
          <DetailCard icon={History} title="Activity" index={6} className="fr-card--wide">
            <ul className="fr-activity">{events.map(event => <li key={event.title} className={event.tone === 'alert' ? 'is-alert' : undefined}>
              <span className="fr-activity-icon">{event.tone === 'alert' ? <Undo2 size={15} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}</span>
              <div><strong>{event.title}</strong>{event.detail && <p>{event.detail}</p>}</div>
              <time>{event.meta}</time>
            </li>)}</ul>
          </DetailCard>

          </DetailPanel>
          {!usesDetailTabs && (success?.id === id || record.reversalAvailability?.action || reversalBlocked) &&
            <DetailCard icon={Undo2} title="Actions" index={7} className="fr-card--wide">{reversalControls}</DetailCard>}

        </>}
  </div>;
}

function ReversalForm({ record, onSuccess, danger = false }) {
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const refund = record.reversalAvailability.action === 'refund';
  const simulated = record.reversalAvailability.action === 'cancel-sandbox';
  const action = refund ? 'Cancel request and refund' : simulated ? 'Cancel test payment' : 'Cancel deferred charge';
  return <section className="financial-reversal" aria-label="Reverse charge">
    {!confirming ? <button type="button" className={danger ? 'danger fr-reversal-danger' : 'secondary'} onClick={() => setConfirming(true)}>{action}</button> :
      <form onSubmit={async event => {
        event.preventDefault();
        if (saving) return;
        const reason = String(new FormData(event.currentTarget).get('reason')).trim();
        if (!reason) { setError('Enter a reason before confirming.'); return; }
        setSaving(true);
        setError('');
        try {
          await reverseFinancialRecord(record.id, reason);
          onSuccess(refund ? 'The payment was refunded to the student wallet.'
            : simulated ? 'The test payment was cancelled. The wallet balance was not changed.' : 'The deferred charge was cancelled.');
        } catch (failure) {
          setError(failure.response?.data?.message || 'The reversal could not be completed. Refresh the record and try again.');
          setSaving(false);
        }
      }}>
        <h3>Confirm {refund ? 'wallet refund' : simulated ? 'test-payment cancellation' : 'charge cancellation'}</h3>
        <p>{refund ? `${amount(record.amount)} will be credited to the student’s wallet.`
          : simulated ? 'No money was taken during the simulation. The wallet balance will stay the same.'
            : `${amount(record.amount)} will be removed from the next installment. No money will be added to the wallet.`}</p>
        <p>The request will be closed and its unapplied schedule additions and extra hours will be revoked.</p>
        <label>Reason<textarea name="reason" rows={3} maxLength={500} required disabled={saving} /></label>
        {error && <p className="audit-export-status error" role="alert">{error}</p>}
        <div className="audit-filter-actions">
          <button type="submit" className={danger ? 'danger fr-reversal-danger' : undefined} disabled={saving}>{saving ? 'Saving…' : action}</button>
          <button type="button" className="secondary" disabled={saving} onClick={() => { setError(''); setConfirming(false); }}>Keep record unchanged</button>
        </div>
      </form>}
  </section>;
}
