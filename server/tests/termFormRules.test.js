import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cairoWallTime, cairoDeadlineISO, confirmTermDate, suggestTermIdentity, termFormErrors } from '../../client/src/components/admin/termFormRules.js';

test('term identity suggestions follow Winter-led academic years', () => {
  assert.deepEqual(suggestTermIdentity('Winter', '2026-09-01'), { name: 'Winter 2026', academicYear: '2026/2027' });
  assert.deepEqual(suggestTermIdentity('Spring', '2027-02-01'), { name: 'Spring 2027', academicYear: '2026/2027' });
  assert.deepEqual(suggestTermIdentity('Summer', '2027-07-01'), { name: 'Summer 2027', academicYear: '2026/2027' });
  assert.equal(suggestTermIdentity('Winter', ''), null);
});
test('confirmations are day-first and deadline wall times use Cairo independently of the browser zone', () => {
  assert.equal(confirmTermDate('2027-02-01'), '01 Feb 2027');
  assert.equal(confirmTermDate('2027-02-30'), '');
  assert.equal(cairoDeadlineISO('2027-01-31T23:59'), '2027-01-31T21:59:00.000Z');
  assert.equal(cairoDeadlineISO('2027-07-31T23:59'), '2027-07-31T20:59:00.000Z');
  assert.equal(cairoWallTime('2027-07-31T20:59:00Z'), '2027-07-31T23:59');
  assert.match(confirmTermDate('2027-02-01T23:59'), /^01 Feb 2027 at 23:59/);
  assert.throws(() => cairoDeadlineISO('2027-01-31T99:99'), /24-hour/);
});
test('inline constraints allow advising before term start while flagging inverted and out-of-term dates', () => {
  const values = { academicYear: '2026/2027', termStartDate: '2026-09-01', termEndDate: '2027-01-31', teachingStartDate: '2026-09-15', teachingEndDate: '2027-01-15', advisingDeadline: '2026-08-31T23:59', normalStudentSwapDeadline: '2026-09-30T23:59' };
  assert.deepEqual(termFormErrors(values), {});
  assert.ok(termFormErrors({ ...values, termEndDate: '2026-08-01' }).termEndDate);
  assert.ok(termFormErrors({ ...values, teachingStartDate: '2026-08-01' }).teachingStartDate);
  assert.ok(termFormErrors({ ...values, teachingEndDate: '2027-02-01' }).teachingEndDate);
  assert.ok(termFormErrors({ ...values, teachingEndDate: '2026-09-15' }).teachingEndDate);
  assert.ok(termFormErrors({ ...values, advisingDeadline: '2027-02-03T23:59' }).advisingDeadline);
  assert.ok(termFormErrors({ ...values, academicYear: '2026/2028' }).academicYear);
});
