import test from 'node:test';
import assert from 'node:assert/strict';
import { workspaceNavigation } from '../../client/src/components/layout/navigationConfig.js';
import { formatDate, formatDateTime, formatMoney, statusTone } from '../../client/src/utils/presentation.js';

test('nested academic routes keep the correct role parent and current-page label',()=>{
  for(const role of ['Advisor','Coordinator','Administrator']) {
    const prefix=role==='Advisor'?'advisor':role==='Coordinator'?'coordinator':'admin';
    const result=workspaceNavigation(role,`/${prefix}/students/abc/transcript`);
    assert.equal(result.crumbs.at(-1).label,'Transcript');
    assert.equal(result.sectionPath,role==='Advisor'?'/advisor/advising-students':`/${prefix}/students`);
    assert.equal(result.crumbs[1].to,role==='Advisor'?'/advisor/advising-students/abc':`/${prefix}/students/abc`);
  }
  assert.equal(workspaceNavigation('Administrator','/admin/course-offerings/new').crumbs.at(-1).label,'Create offering');
  assert.equal(workspaceNavigation('Advisor','/advisor/graduation-plans/drafts').crumbs.at(-1).label,'Plan builder');
  assert.equal(workspaceNavigation('Coordinator','/coordinator/extra-hours-requests/financial-records').crumbs.at(-1).label,'Financial records');
  assert.equal(workspaceNavigation('Coordinator','/coordinator/extra-hours-requests/financial-records/abc').crumbs[1].to,'/coordinator/extra-hours-requests/financial-records');
  assert.equal(workspaceNavigation('Normal Student','/student/schedule').crumbs.at(-1).label,'My schedule');
});

test('presentation formats unambiguous Cairo dates and preserves missing amounts',()=>{
  assert.equal(formatDate('2026-11-11T23:30:00Z'),'12 Nov 2026');
  assert.match(formatDateTime('2026-11-11T23:30:00Z'),/12 Nov 2026.*01:30/);
  assert.equal(formatDate('not-a-date'),'—');
  assert.equal(formatDateTime(null),'—');
  assert.match(formatMoney(3200),/3,200\.00/);
  assert.match(formatMoney(0),/0\.00/);
  assert.equal(formatMoney(undefined),'—');
  assert.equal(formatMoney('invalid'),'—');
});

test('status variants distinguish unpublished and inactive from their positive counterparts',()=>{
  assert.equal(statusTone('Published'),'success');
  assert.equal(statusTone('Unpublished'),'neutral');
  assert.equal(statusTone('Active'),'success');
  assert.equal(statusTone('Inactive'),'danger');
  assert.equal(statusTone('Schedule Processed'),'success');
  assert.equal(statusTone('Schedule Reopened'),'warning');
  assert.equal(statusTone('Private Draft'),'neutral');
  assert.equal(statusTone('Unpaid'),'neutral');
  assert.equal(statusTone('Refund Pending'),'warning');
  assert.equal(statusTone('Refunded'),'success');
});
