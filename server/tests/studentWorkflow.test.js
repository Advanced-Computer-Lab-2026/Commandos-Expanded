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
test('advising statuses follow schedule actions rather than editable User snapshots', () => {
  for (const status of ['Processed', 'Reopened']) {
    assert.equal(workflowFor({ role: 'Advising Student', workflowStatus: 'Draft' }, { status }).workflowStatus, status);
  }
  assert.equal(workflowFor({ role: 'Advising Student', workflowStatus: 'Processed' }).workflowStatus, 'Not Started');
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
  assert.equal(workflowFor({ role: 'Normal Student', workflowStatus: 'Swap Withdrawn' }, { scheduleType: 'Standard', status: 'Draft' }).workflowStatus, null);
});

test('missing normal schedule overrides old workflow and swap records', () => {
  const result = workflowFor({ role: 'Normal Student', workflowStatus: 'Schedule Assigned' }, null, { status: 'Open' });
  assert.equal(result.workflowStatus, null);
  assert.equal(result.blockingStep, 'Awaiting Schedule Processing');
});

test('advising blockers derive from pending approvals, review and settlement actions', () => {
  const student = { role: 'Advising Student', workflowStatus: 'Processed', blockingStep: 'None' };
  const draft = { scheduleType: 'Advising', status: 'Draft' };
  const cases = [
    [null, [], 'Not Started', 'Awaiting Draft Creation'],
    [draft, [], 'Draft', 'Awaiting Draft Completion'],
    [{ ...draft, reopeningReason: 'Correction' }, [], 'Reopened', 'Awaiting Draft Completion'],
    [{ ...draft, status: 'Ready for Student Review' }, [], 'Ready for Student Review', 'Awaiting Student Review'],
    [draft, [{ type: 'Slot Change', status: 'Pending' }], 'Change Request Pending', 'Awaiting Slot-Change Decision'],
    [draft, [{ type: 'Financial Reversal', status: 'Pending' }], 'Pending Approval', 'Awaiting Coordinator Approval'],
    [draft, [{ type: 'Extra Hours', status: 'Approved', settlementStatus: 'Awaiting Payment Choice' }], 'Awaiting Payment Choice', 'Awaiting Payment Choice'],
    [draft, [{ type: 'Extra Hours', status: 'Approved', paymentChoice: 'Pay Now', settlementStatus: 'Awaiting Payment Choice' }], 'Awaiting Payment Choice', 'Awaiting Payment Completion'],
    [draft, [{ type: 'Extra Hours', status: 'Approved', settlementStatus: 'Deferred to Next Installment', isHoursActivated: true }], 'Deferred to Next Installment', 'Awaiting Schedule Processing'],
    [{ ...draft, status: 'Processed' }, [{ type: 'Slot Change', status: 'Pending' }], 'Processed', null],
  ];
  for (const [schedule, requests, status, blocker] of cases) {
    const result = workflowFor(student, schedule, null, requests);
    assert.equal(result.workflowStatus, status); assert.equal(result.blockingStep, blocker);
  }
  assert.equal(workflowFor(student, { ...draft, validationIssues: ['Slot clash'] }).blockingStep, 'Schedule Validation Issue');
});
