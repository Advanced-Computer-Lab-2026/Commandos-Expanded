const zone = 'Africa/Cairo';
const dateFormat = new Intl.DateTimeFormat('en-GB', { day:'2-digit', month:'short', year:'numeric', timeZone:zone });
const timeFormat = new Intl.DateTimeFormat('en-GB', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit', hourCycle:'h23', timeZone:zone });
function validDate(value) { const date = value ? new Date(value) : null; return date && Number.isFinite(date.getTime()) ? date : null; }
export function formatDate(value) { const date = validDate(value); return date ? dateFormat.format(date) : '—'; }
export function formatDateTime(value) { const date = validDate(value); return date ? timeFormat.format(date) : '—'; }
export const formatMoney = value => value == null || value === '' || !Number.isFinite(Number(value)) ? '—' : new Intl.NumberFormat('en-GB', { style:'currency', currency:'EGP' }).format(Number(value));
export function statusTone(status = '') {
  if (/rejected|failed|inactive|cancelled|unattended/i.test(status)) return 'danger';
  if (/probation/i.test(status)) return 'probation';
  if (/bachelor.*eligible|^eligible$/i.test(status)) return 'eligible';
  if (/pending|awaiting|submitted|reopened|probation|ready|deferred/i.test(status)) return 'warning';
  if (/\b(approved|accepted|processed|completed|paid|published|active|refunded)\b|\bgood (academic )?standing\b/i.test(status)) return 'success';
  return 'neutral';
}
