import { ApiError } from './ApiError.js';
import { checkDeadline } from '../services/academicTermService.js';

export const preferenceKeys = [
  'preferredDays', 'avoidedDays', 'preferredTimeRanges', 'avoidedTimeRanges',
  'preferredGroups', 'desiredDaysOff', 'optionalNote',
];
export const preferenceRuleNotice = 'Preferences are optional and not guaranteed. Mandatory courses, prerequisites, published offerings, capacity, timetable clashes, credit-hour limits and approved extra-hour rules remain authoritative.';
const days = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

export const referenceId = value => String(value?._id ?? value ?? '');
export const extraHoursStudentRoles = ['Advising Student', 'Normal Student'];

export function requireActor(actor, roles) {
  if (!actor?._id) throw new ApiError(401, 'Please sign in to continue.');
  if (!roles.includes(actor.role)) throw new ApiError(403, 'You do not have access to this resource.');
}
export function canManageAdvisingSchedule(actor, student) {
  return actor?.role === 'Coordinator' || (actor?.role === 'Advisor' && Boolean(referenceId(actor))
    && referenceId(student?.assignedAdvisor) === referenceId(actor));
}
export function requireScheduleManager(actor, student) {
  requireActor(actor, ['Advisor', 'Coordinator']);
  if (!canManageAdvisingSchedule(actor, student)) throw new ApiError(403, 'You may manage schedules only for advising students assigned to you.');
}
export function validateId(id) {
  if (typeof id !== 'string' || !/^[a-f\d]{24}$/i.test(id)) throw new ApiError(400, 'Invalid record ID.');
  return id;
}
export function transcriptTarget(actor, id = referenceId(actor)) {
  requireActor(actor, ['Advising Student', 'Advisor', 'Coordinator']);
  validateId(id);
  if (actor.role === 'Advising Student' && referenceId(actor) !== id) throw new ApiError(403, 'You may download only your own transcript.');
  return id;
}

export function assertPreferenceDeadline(term, now = new Date()) {
  checkDeadline(term, 'advising', now);
}
function stringList(value, name, allowed) {
  if (!Array.isArray(value) || value.length > 100 || value.some(item => typeof item !== 'string' || !item.trim() || item.length > 100)) {
    throw new ApiError(400, `Invalid ${name}.`);
  }
  const result = value.map(item => item.trim());
  if (new Set(result).size !== result.length || (allowed && result.some(item => !allowed.includes(item)))) throw new ApiError(400, `Invalid ${name}.`);
  return result;
}
function timeRanges(value, name) {
  if (!Array.isArray(value) || value.length > 100) throw new ApiError(400, `Invalid ${name}.`);
  return value.map(item => {
    if (!item || Object.keys(item).some(key => !['startTime', 'endTime'].includes(key))
      || typeof item.startTime !== 'string' || typeof item.endTime !== 'string'
      || !timePattern.test(item.startTime) || !timePattern.test(item.endTime) || item.startTime >= item.endTime) {
      throw new ApiError(400, `Invalid ${name}: use an increasing HH:mm range.`);
    }
    return { startTime: item.startTime, endTime: item.endTime };
  });
}
export function validatePreferences(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).some(key => ![...preferenceKeys, 'priorityOrder', 'priorityRank'].includes(key))) {
    throw new ApiError(400, 'Unsupported preference fields. Student and term are selected by the server.');
  }
  const values = {};
  for (const name of ['preferredDays', 'avoidedDays', 'desiredDaysOff']) values[name] = stringList(body[name] ?? [], name, days);
  values.preferredGroups = stringList(body.preferredGroups ?? [], 'preferredGroups');
  for (const name of ['preferredTimeRanges', 'avoidedTimeRanges']) values[name] = timeRanges(body[name] ?? [], name);
  if (typeof (body.optionalNote ?? '') !== 'string' || (body.optionalNote ?? '').length > 2000) throw new ApiError(400, 'The optional note must be at most 2000 characters.');
  values.optionalNote = (body.optionalNote ?? '').trim();
  values.priorityRank = body.priorityRank ?? 1;
  if (!Number.isSafeInteger(values.priorityRank) || values.priorityRank < 1) throw new ApiError(400, 'Priority rank must be a positive whole number.');
  if (values.preferredDays.some(day => values.avoidedDays.includes(day) || values.desiredDaysOff.includes(day))) throw new ApiError(400, 'A preferred day cannot also be avoided or a desired day off.');
  if (values.preferredTimeRanges.some(a => values.avoidedTimeRanges.some(b => a.startTime < b.endTime && b.startTime < a.endTime))) throw new ApiError(400, 'Preferred and avoided time ranges cannot overlap.');
  const active = preferenceKeys.filter(key => values[key].length > 0);
  const priorityOrder = body.priorityOrder ?? active;
  if (!Array.isArray(priorityOrder) || priorityOrder.length !== active.length || new Set(priorityOrder).size !== active.length
    || priorityOrder.some(key => !active.includes(key))) throw new ApiError(400, 'Rank each non-empty preference category exactly once.');
  return { values, priorityOrder };
}

export function mandatoryCandidates(student, courses, removals) {
  const reasons = new Map();
  for (const [field, reason] of [['failedCourses', 'Failed'], ['unattendedCourses', 'Unattended']]) {
    for (const value of student[field] ?? []) {
      const id = referenceId(value);
      reasons.set(id, [...new Set([...(reasons.get(id) ?? []), reason])]);
    }
  }
  const byId = new Map(courses.map(course => [referenceId(course), course]));
  return [...reasons].map(([id, sourceReasons]) => {
    const course = byId.get(id);
    const removal = removals.find(item => referenceId(item.course) === id && item.status === 'Approved');
    return {
      id, code: course?.code ?? 'Unavailable', name: course?.name ?? 'Course record unavailable',
      creditHours: course?.creditHours ?? null, reasons: sourceReasons, mandatory: !removal,
      removal: removal ? { id: referenceId(removal), reviewedAt: removal.reviewedAt ?? null, note: removal.coordinatorResponseNote ?? '' } : null,
      courseMissing: !course,
    };
  });
}

export function cents(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0
    || Math.abs(value * 100 - Math.round(value * 100)) > 1e-6 || !Number.isSafeInteger(Math.round(value * 100))) {
    throw new ApiError(409, 'Wallet data contains an invalid amount.');
  }
  return Math.round(value * 100);
}
export function deriveWalletHistory(balance, records) {
  let running = cents(balance);
  const refunds = records.filter(item => item.recordType === 'Refund' && ['Completed', 'Refunded'].includes(item.status));
  // A reversed receipt alone does not preserve a reliable refund amount/date event.
  if (records.some(item => item.recordType === 'Payment Receipt' && item.status === 'Refunded'
    && !refunds.some(refund => referenceId(refund.request) === referenceId(item.request)))) {
    throw new ApiError(409, 'A refunded payment has no explicit refund record. Wallet history cannot be derived reliably.');
  }
  const events = records.filter(item => refunds.includes(item)
    || (item.recordType === 'Payment Receipt' && item.settlementOption === 'Wallet' && ['Completed', 'Refunded'].includes(item.status)))
    .map(item => {
      if (!item.createdAt || !Number.isFinite(new Date(item.createdAt).getTime()) || !referenceId(item.request)) throw new ApiError(409, 'A wallet transaction is missing its date or related request.');
      return { id: referenceId(item), type: item.recordType === 'Refund' ? 'Refund credit' : 'Payment debit',
        amountCents: cents(item.amount), date: new Date(item.createdAt).toISOString(), requestId: referenceId(item.request),
        paymentReference: item.transactionReference ?? null };
    }).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  // FinancialRecord has no sequence or balanceAfter. Equal timestamps cannot establish intermediate balances.
  if (events.some((event, i) => i > 0 && event.date === events[i - 1].date)) throw new ApiError(409, 'Wallet transactions share a timestamp; their resulting balances cannot be ordered reliably.');
  const transactions = events.map(event => {
    const resultingBalance = running / 100;
    running -= event.type === 'Refund credit' ? event.amountCents : -event.amountCents;
    if (!Number.isSafeInteger(running) || running < 0) throw new ApiError(409, 'Wallet records do not reconcile with the current balance.');
    const { amountCents, ...fields } = event;
    return { ...fields, amount: amountCents / 100, resultingBalance };
  });
  return { balance, openingBalance: running / 100, transactions, historyBasis: 'Explicit financial records; opening balance inferred from the current wallet balance.' };
}

