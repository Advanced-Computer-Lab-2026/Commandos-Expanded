import test from 'node:test';
import assert from 'node:assert/strict';
import { ROLE_NAV, workspaceNavigation } from '../../client/src/components/layout/navigationConfig.js';
import { cairoDateKey, formatDate, formatDateTime, formatMoney, statusTone } from '../../client/src/utils/presentation.js';

test('nested academic routes keep the correct role parent and current-page label',()=>{
  for(const role of ['Advisor','Coordinator','Administrator']) {
    const prefix=role==='Advisor'?'advisor':role==='Coordinator'?'coordinator':'admin';
    const result=workspaceNavigation(role,`/${prefix}/students/abc/transcript`);
    assert.equal(result.crumbs.at(-1).label,'Transcript');
    assert.equal(result.sectionPath,role==='Advisor'?'/advisor/advising-students':`/${prefix}/students`);
    assert.equal(result.crumbs[1].to,role==='Advisor'?'/advisor/advising-students/abc':`/${prefix}/students/abc`);
  }
  assert.equal(workspaceNavigation('Administrator','/admin/course-offerings/new').crumbs.at(-1).label,'Create offering');
  const advisorPlans = workspaceNavigation('Advisor','/advisor/graduation-plans/drafts');
  assert.equal(advisorPlans.crumbs.at(-1).label,'Graduation plans');
  assert.equal(advisorPlans.sectionPath,'/advisor/graduation-plans/drafts');
  assert.equal(ROLE_NAV.Advisor.flatMap(group => group.items).find(([label]) => label === 'Graduation plans')[1], '/advisor/graduation-plans/drafts');
  const planningNavigation = ROLE_NAV.Advisor.find(group => group.group === 'Academic planning').items;
  assert.deepEqual(planningNavigation.map(([label, path]) => [label, path]), [['Graduation plans', '/advisor/graduation-plans/drafts'], ['Exit-exam request', '/advisor/exit-exams']]);
  assert.equal(workspaceNavigation('Advisor','/advisor/exit-exams').crumbs.at(-1).label, 'Exit-exam request');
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

test('the removal queue uses the displayed Cairo day around midnight', () => {
  assert.equal(cairoDateKey('2026-11-12T21:59:59Z'), '2026-11-12');
  assert.equal(cairoDateKey('2026-11-12T22:00:00Z'), '2026-11-13');
  assert.equal(cairoDateKey('2026-11-12T23:38:03.241Z'), '2026-11-13');
  assert.equal(cairoDateKey(null), '');
  assert.equal(cairoDateKey('invalid'), '');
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
