import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePreferences, assertPreferenceDeadline, mandatoryCandidates, deriveWalletHistory, transcriptTarget } from '../utils/advisingRules.js';
const id = 'a'.repeat(24), other = 'b'.repeat(24);

test('deadline permits one millisecond before, blocks exactly at and after, and blocks invalid configuration', () => {
  const term = { advisingDeadline: '2026-10-10T12:00:00Z' };
  assert.doesNotThrow(() => assertPreferenceDeadline(term, new Date('2026-10-10T11:59:59.999Z')));
  for (const timestamp of ['2026-10-10T12:00:00Z', '2026-10-10T12:00:00.001Z'])
    assert.throws(() => assertPreferenceDeadline(term, new Date(timestamp)), { status: 409 });
  for (const value of [null, {}, { advisingDeadline: 'bad' }]) assert.throws(() => assertPreferenceDeadline(value), { status: 409 });
});

test('all preference categories and explicit highest-first ranking validate; empty is allowed', () => {
  const input = { preferredDays: ['Sunday'], avoidedDays: ['Friday'], desiredDaysOff: ['Saturday'],
    preferredGroups: ['G14'], preferredTimeRanges: [{ startTime: '08:30', endTime: '12:30' }],
    avoidedTimeRanges: [{ startTime: '14:00', endTime: '18:00' }], optionalNote: ' Morning ', priorityRank: 2,
    priorityOrder: ['optionalNote', 'desiredDaysOff', 'preferredDays', 'preferredTimeRanges', 'preferredGroups', 'avoidedDays', 'avoidedTimeRanges'] };
  assert.equal(validatePreferences(input).values.optionalNote, 'Morning');
  assert.deepEqual(validatePreferences(input).priorityOrder, input.priorityOrder);
  assert.deepEqual(validatePreferences({}).priorityOrder, []);
});

for (const [label, input] of [
  ['student override', { student: other }], ['term override', { term: id }], ['Mongo operator', { $set: {} }],
  ['array body', []], ['null body', null], ['unknown day', { preferredDays: ['Funday'] }],
  ['duplicate day', { avoidedDays: ['Friday', 'Friday'] }], ['contradictory day', { preferredDays: ['Sunday'], avoidedDays: ['Sunday'] }],
  ['desired day off conflict', { preferredDays: ['Sunday'], desiredDaysOff: ['Sunday'] }],
  ['invalid time', { preferredTimeRanges: [{ startTime: '25:00', endTime: '26:00' }] }],
  ['zero duration', { preferredTimeRanges: [{ startTime: '08:30', endTime: '08:30' }] }],
  ['reversed time', { avoidedTimeRanges: [{ startTime: '12:00', endTime: '08:30' }] }],
  ['overlap', { preferredTimeRanges: [{ startTime: '08:00', endTime: '12:00' }], avoidedTimeRanges: [{ startTime: '10:00', endTime: '14:00' }] }],
  ['extra range property', { preferredTimeRanges: [{ startTime: '08:00', endTime: '12:00', student: id }] }],
  ['groups not strings', { preferredGroups: [1] }], ['duplicate groups', { preferredGroups: ['G1', ' G1 '] }],
  ['long note', { optionalNote: 'x'.repeat(2001) }], ['non-string note', { optionalNote: {} }],
  ['fractional rank', { priorityRank: 1.5 }], ['negative rank', { priorityRank: -1 }],
  ['missing priority', { preferredDays: ['Sunday'], priorityOrder: [] }],
  ['duplicate priority', { preferredDays: ['Sunday'], optionalNote: 'x', priorityOrder: ['preferredDays', 'preferredDays'] }],
  ['unknown priority', { preferredDays: ['Sunday'], priorityOrder: ['course'] }],
]) test(`preference validation rejects ${label}`, () => assert.throws(() => validatePreferences(input), { status: 400 }));

test('mandatory candidate sources deduplicate; only approved status removes mandatory classification', () => {
  const candidates = mandatoryCandidates({ failedCourses: [id, id], unattendedCourses: [id, other] }, [{ _id: id, code: 'CS1', name: 'Course', creditHours: 4 }], [{ course: id, status: 'Pending' }, { course: other, status: 'Approved' }]);
  assert.equal(candidates.length, 2); assert.deepEqual(candidates[0].reasons, ['Failed', 'Unattended']);
  assert.equal(candidates[0].mandatory, true); assert.equal(candidates[1].mandatory, false); assert.equal(candidates[1].courseMissing, true);
  assert.deepEqual(mandatoryCandidates({}, [], []), []);
});

const record = (fields = {}) => ({ _id: id, request: other, amount: 100, createdAt: '2026-10-01T12:00:00Z', status: 'Completed', recordType: 'Payment Receipt', settlementOption: 'Wallet', ...fields });
test('wallet derives credit/debit resulting balances in cents and excludes gateway/deferred/cancellations', () => {
  const records = [record(), record({ _id: other, amount: 50, recordType: 'Refund', createdAt: '2026-10-02T12:00:00Z' }),
    record({ settlementOption: 'Payment Gateway' }), record({ recordType: 'Deferred-Payment Confirmation' }), record({ recordType: 'Charge Cancellation' })];
  const result = deriveWalletHistory(150, records);
  assert.equal(result.openingBalance, 200); assert.equal(result.transactions.length, 2);
  assert.equal(result.transactions[0].type, 'Refund credit'); assert.equal(result.transactions[0].resultingBalance, 150);
  assert.equal(result.transactions[1].type, 'Payment debit'); assert.equal(result.transactions[1].resultingBalance, 100);
  assert.deepEqual(deriveWalletHistory(0, []).transactions, []);
});
for (const value of [-1, NaN, Infinity, 0.001, '100', Number.MAX_SAFE_INTEGER])
  test(`wallet rejects invalid stored amount ${String(value)}`, () => assert.throws(() => deriveWalletHistory(value, []), { status: 409 }));
test('wallet refuses ambiguous ordering, missing refunds, invalid dates, and negative reconciliation', () => {
  for (const records of [[record(), record({ _id: other })], [record({ status: 'Refunded' })], [record({ createdAt: 'bad' })], [record({ request: null })], [record({ recordType: 'Refund', amount: 500 })]])
    assert.throws(() => deriveWalletHistory(100, records), { status: 409 });
});
test('transcript own-only and staff role authorization is enforced independently of HTTP middleware', () => {
  assert.equal(transcriptTarget({ _id: id, role: 'Advising Student' }), id);
  assert.throws(() => transcriptTarget({ _id: id, role: 'Advising Student' }, other), { status: 403 });
  for (const role of ['Advisor', 'Coordinator']) assert.equal(transcriptTarget({ _id: id, role }, other), other);
  for (const role of ['Normal Student', 'Administrator']) assert.throws(() => transcriptTarget({ _id: id, role }, other), { status: 403 });
  assert.throws(() => transcriptTarget(null, id), { status: 401 });
  assert.throws(() => transcriptTarget({ _id: id, role: 'Advisor' }, 'bad'), { status: 400 });
});
