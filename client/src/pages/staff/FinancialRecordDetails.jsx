import { formatMoney, formatDateTime } from '../../utils/presentation';
import StatusBadge from '../../components/layout/StatusBadge';
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock, Check, CircleUserRound, Copy, CreditCard, FileText, Undo2, Wallet } from 'lucide-react';
import { getFinancialRecord, reverseFinancialRecord } from '../../api/staffFinancialRecordsApi';
import './financialRecords.css';
import StudentRecordSections from '../../components/coordinator/StudentRecordSections';
import Modal from '../../components/admin/Modal';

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

export function FinancialRecordDetailsPage() {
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
  const requestCard = record && <DetailCard icon={FileText} title="Request" index={3}>
    <DetailRows rows={[['Request ID', record.requestId, true], ['Record ID', record.id, true], ['Request status', record.request?.status], ['Requested hours', record.request?.hours], ['Academic term', record.request?.term && `${record.request.term.name} (${record.request.term.academicYear})`]]} />
  </DetailCard>;
  const reversalCard = record?.reversal && <DetailCard icon={Undo2} title="Reversal" index={4} tone="alert">
    <DetailRows rows={[['Reversed by', record.reversal.by], ['Reversal date', date(record.reversal.date)], ['Reason', record.reversal.reason]]} />
  </DetailCard>;
  return <div className="financial-records fr-details student-record-page">
    <div className="fr-head">
      <div><p className="eyebrow">EXTRA-HOURS FINANCES</p><h1>Financial record details</h1></div>
      <div className="portal-page-actions">
        <Link className="table-action-button" to={{ pathname: pathname.replace(/\/[^/]+\/?$/, ''), search }}><ArrowLeft size={15} aria-hidden="true" /> Back to financial records</Link>

      </div>
    </div>
    {!current ? <div className="resource-state" role="status"><span className="fr-spinner" aria-hidden="true" /> Loading record…</div>
      : current.error ? <div className="resource-state" role="alert">{current.error}<button type="button" className="secondary" onClick={() => { setResult(null); setRevision(value => value + 1); }}>Retry</button></div>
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

          <StudentRecordSections label="Financial record sections" sections={[{ id: 'overview', label: 'Record details', content: <div className="fr-columns">
            <div className="fr-column">
              {paymentCard}
              {record.reversal ? studentCard : null}
            </div>
            <div className="fr-column">
              {requestCard}
              {record.reversal ? reversalCard : studentCard}
            </div>
          </div> },
          { id: 'courses', label: 'Requested courses', content: courses.length ? <div className="table-scroll"><table><thead><tr><th>Course</th><th>Name</th><th>Hours</th><th>Billable hours</th><th>Subtotal</th></tr></thead><tbody>{courses.map((course, index) => <tr key={`${course.courseCode}-${index}`}><td>{course.courseCode}</td><td>{course.courseName}</td><td>{course.creditHours}</td><td>{course.extraCreditHours ?? course.creditHours}</td><td>{amount(course.subtotal)}</td></tr>)}</tbody></table></div> : <p>No requested courses recorded.</p> },
          { id: 'activity', label: 'Activity history', content: <div className="table-scroll"><table><thead><tr><th>Event</th><th>Details</th><th>Date (Cairo)</th></tr></thead><tbody>{events.map(event => <tr key={event.title}><td>{event.title}</td><td>{event.detail || '—'}</td><td>{event.meta}</td></tr>)}</tbody></table></div> },
          ]} />

          {(success?.id === id || record.reversalAvailability?.action || reversalBlocked) &&
            <DetailCard icon={Undo2} title="Actions" index={7} className="fr-card--wide">
              {success?.id === id && <p className="fr-success" role="status"><Check size={16} aria-hidden="true" /> {success.message}</p>}
              {record.reversalAvailability?.action
                ? <ReversalForm key={id} record={record} onSuccess={message => {
                  setSuccess({ id, message });
                  setResult(null);
                  setRevision(value => value + 1);
                }} />
                : reversalBlocked && <p className="financial-reversal">{record.reversalAvailability.blocked}</p>}
            </DetailCard>}
        </>}
  </div>;
}

function ReversalForm({ record, onSuccess }) {
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const refund = record.reversalAvailability.action === 'refund';
  const simulated = record.reversalAvailability.action === 'cancel-sandbox';
  const action = refund ? 'Cancel request and refund' : simulated ? 'Cancel test payment' : 'Cancel deferred charge';
  return <section className="financial-reversal" aria-label="Reverse charge">
    {!confirming ? <button type="button" className="secondary" onClick={() => setConfirming(true)}>{action}</button> :
      <Modal title={action} busy={saving} onClose={() => { setError(''); setConfirming(false); }}><form onSubmit={async event => {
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
          <button type="submit" disabled={saving}>{saving ? 'Saving…' : action}</button>
          <button type="button" className="secondary" disabled={saving} onClick={() => { setError(''); setConfirming(false); }}>Keep record unchanged</button>
        </div>
      </form></Modal>}
  </section>;
}
