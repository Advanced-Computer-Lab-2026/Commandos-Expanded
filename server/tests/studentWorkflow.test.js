import test from 'node:test';
import assert from 'node:assert/strict';
import { workflowFor, normalStatuses, advisingStatuses } from '../services/studentWorkflow.js';
test('student roles have disjoint workflow values and unassigned normal students have no advising status', () => {
  assert.ok(normalStatuses.every(status => !advisingStatuses.includes(status)));
  const normal = workflowFor({ role: 'Normal Student', workflowStatus: 'Not Started' });
  assert.equal(normal.workflowStatus, null);
  assert.equal(normal.blockingStep, 'Awaiting Schedule Processing');
  assert.equal(workflowFor({ role: 'Normal Student' }, { status: 'Processed' }).workflowStatus, 'Schedule Assigned');
});
test('normal swap statuses and blockers follow the normal workflow', () => {
  for (const [state, expected] of Object.entries({ Open: 'Swap Request Open', Completed: 'Swap Completed', Withdrawn: 'Swap Withdrawn', Expired: 'Swap Expired' })) {
    const result = workflowFor({ role: 'Normal Student' }, { status: 'Processed' }, { status: state });
    assert.equal(result.workflowStatus, expected);
    assert.equal(result.blockingStep, state === 'Open' ? 'Awaiting Swap Completion' : null);
  }
});
test('advising processing and reopening have separate display/filter values; review and incomplete blockers are explicit', () => {
  for (const state of ['Processed', 'Reopened']) assert.equal(workflowFor({ role: 'Advising Student', workflowStatus: state }).workflowStatus, state);
  assert.equal(workflowFor({ role: 'Advising Student', workflowStatus: 'Ready for Student Review' }).blockingStep, 'Awaiting Student Review');
  assert.equal(workflowFor({ role: 'Advising Student', workflowStatus: 'Draft' }).blockingStep, 'Awaiting Draft Completion');
});
test('current schedule actions override stale student snapshots and provide their update time', () => {
  const updatedAt = new Date('2026-10-07T10:00:00Z');
  const advising = { role: 'Advising Student', workflowStatus: 'Not Started' };
  const review = workflowFor(advising, { scheduleType: 'Advising', status: 'Ready for Student Review', updatedAt });
  assert.equal(review.workflowStatus, 'Ready for Student Review');
  assert.equal(review.blockingStep, 'Awaiting Student Review');
  assert.equal(review.lastUpdate, updatedAt);
  for (const status of ['Processed', 'Reopened']) {
    assert.equal(workflowFor(advising, { scheduleType: 'Advising', status }).workflowStatus, status);
  }
  assert.equal(workflowFor({ role: 'Normal Student', workflowStatus: 'Swap Withdrawn' }, { scheduleType: 'Standard', status: 'Draft' }).workflowStatus, 'Schedule Assigned');
});

test('missing normal schedule overrides old workflow and swap records', () => {
  const result = workflowFor({ role: 'Normal Student', workflowStatus: 'Schedule Assigned' }, null, { status: 'Open' });
  assert.equal(result.workflowStatus, null);
  assert.equal(result.blockingStep, 'Awaiting Schedule Processing');
});

test('advising blockers identify each outstanding workflow step', () => {
  const expected = {
    'Not Started': 'Awaiting Draft Creation',
    Draft: 'Awaiting Draft Completion',
    Reopened: 'Awaiting Draft Completion',
    'Ready for Student Review': 'Awaiting Student Review',
    'Change Request Pending': 'Awaiting Slot-Change Decision',
    'Pending Approval': 'Awaiting Coordinator Approval',
    'Awaiting Payment Choice': 'Awaiting Payment Choice',
    'Deferred to Next Installment': 'Awaiting Schedule Processing',
    'Ready to Process': 'Awaiting Schedule Processing',
    Processed: null,
  };
  for (const [workflowStatus, blocker] of Object.entries(expected)) {
    assert.equal(workflowFor({ role: 'Advising Student', workflowStatus }).blockingStep, blocker);
  }
  assert.equal(workflowFor({ role: 'Advising Student' }, {
    scheduleType: 'Advising', status: 'Draft', validationIssues: ['Slot clash'],
  }).blockingStep, 'Schedule Validation Issue');
  const awaitingPayment = { role: 'Advising Student', workflowStatus: 'Awaiting Payment Choice', blockingStep: 'Awaiting Payment Completion' };
  assert.equal(workflowFor(awaitingPayment).blockingStep, 'Awaiting Payment Completion');
  assert.equal(workflowFor(awaitingPayment, { scheduleType: 'Advising', status: 'Processed' }).blockingStep, null);
});
