import test from 'node:test';
import assert from 'node:assert/strict';
import { workflowFor, normalStatuses, advisingStatuses } from '../services/studentWorkflow.js';
test('student roles have disjoint workflow values and unassigned normal students have no advising status', () => {
  assert.ok(normalStatuses.every(status => !advisingStatuses.includes(status)));
  const normal = workflowFor({ role: 'Normal Student', workflowStatus: 'Not Started' });
  assert.equal(normal.workflowStatus, null);
  assert.equal(normal.blockingStep, 'Schedule not assigned');
  assert.equal(workflowFor({ role: 'Normal Student' }, { status: 'Processed' }).workflowStatus, 'Schedule Assigned');
});
test('normal swap statuses and blockers follow the normal workflow', () => {
  for (const [state, expected] of Object.entries({ Open: 'Swap Request Open', Completed: 'Swap Completed', Withdrawn: 'Swap Withdrawn', Expired: 'Swap Expired' })) {
    const result = workflowFor({ role: 'Normal Student' }, { status: 'Processed' }, { status: state });
    assert.equal(result.workflowStatus, expected);
    assert.equal(result.blockingStep, state === 'Open' ? 'Pending swap request' : null);
  }
});
test('advising processing and reopening have separate display/filter values; review and incomplete blockers are explicit', () => {
  for (const state of ['Processed', 'Reopened']) assert.equal(workflowFor({ role: 'Advising Student', workflowStatus: state }).workflowStatus, state);
  assert.equal(workflowFor({ role: 'Advising Student', workflowStatus: 'Ready for Student Review' }).blockingStep, 'Pending student review');
  assert.equal(workflowFor({ role: 'Advising Student', workflowStatus: 'Draft' }).blockingStep, 'Schedule incomplete');
});
test('current schedule actions override stale student snapshots and provide their update time', () => {
  const updatedAt = new Date('2026-10-07T10:00:00Z');
  const advising = { role: 'Advising Student', workflowStatus: 'Not Started' };
  const review = workflowFor(advising, { scheduleType: 'Advising', status: 'Ready for Student Review', updatedAt });
  assert.equal(review.workflowStatus, 'Ready for Student Review');
  assert.equal(review.blockingStep, 'Pending student review');
  assert.equal(review.lastUpdate, updatedAt);
  for (const status of ['Processed', 'Reopened']) {
    assert.equal(workflowFor(advising, { scheduleType: 'Advising', status }).workflowStatus, status);
  }
  assert.equal(workflowFor({ role: 'Normal Student', workflowStatus: 'Swap Withdrawn' }, { scheduleType: 'Standard', status: 'Draft' }).workflowStatus, 'Schedule Assigned');
});

test('missing normal schedule overrides old workflow and swap records', () => {
  const result = workflowFor({ role: 'Normal Student', workflowStatus: 'Schedule Assigned' }, null, { status: 'Open' });
  assert.equal(result.workflowStatus, null);
  assert.equal(result.blockingStep, 'Schedule not assigned');
});
