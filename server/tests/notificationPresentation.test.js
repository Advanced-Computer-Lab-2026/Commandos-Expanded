import { test } from 'node:test';
import assert from 'node:assert/strict';
import { notificationSummary, notificationAction, notificationDestination } from '../../client/src/utils/notificationPresentation.js';
test('notification summary removes only a repeated event suffix and preserves student context', () => {
  assert.equal(notificationSummary({ title: 'Graduation plan submitted', message: 'Student (97-80015): graduation plan submitted.' }), 'Student (97-80015)');
  assert.equal(notificationSummary({ title: 'Updated', message: 'Student: Credits changed from 15 to 18.' }), 'Student: Credits changed from 15 to 18.');
  assert.equal(notificationSummary({ title: 'Updated', message: 'Updated.' }), '');
});
test('legacy meeting cancellation alerts open the cancelled filter and new ones keep the selected appointment', () => {
  const alert = { category: 'Advising Meeting', title: 'Advising meeting cancelled' };
  assert.equal(notificationDestination({ ...alert, actionLink: '/student/meetings' }), '/student/meetings?status=Cancelled');
  const targeted = '/student/meetings?status=Cancelled&meetingId=64bca47c06f08c2ab8ccb7ed';
  assert.equal(notificationDestination({ ...alert, actionLink: targeted }), targeted);
  assert.equal(notificationDestination({ ...alert, title: 'Advising meeting booked', actionLink: '/student/meetings' }), '/student/meetings');
});
test('notification destinations reject external and malformed paths', () => {
  for (const actionLink of ['//external.test', 'https://external.test', '/\\external.test', null]) assert.equal(notificationAction({ actionLink }), null);
  assert.equal(notificationAction({ actionLink: '/coordinator/exit-exams', category: 'Exit Exam' }), 'View exit-exam request');
  assert.equal(notificationAction({ actionLink: '/coordinator/students?studentType=Advising%20Student', category: 'Deadline Reminder' }), 'View open advising schedules');
  assert.equal(notificationAction({ actionLink: '/student/schedule', category: 'Unknown' }), 'View update');
});
