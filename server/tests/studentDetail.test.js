import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, seed } from './helpers/testApp.js';
import User from '../models/User.js';
import ActivityLog from '../models/ActivityLog.js';

let app;
let f;

before(async () => {
  app = await startTestApp();
});
after(() => app.stop());
beforeEach(async () => {
  f = await seed();
});

const detail = (id, user) => app.call('GET', `/student-details/${id}`, user);

describe('Req 9 — student detail view', () => {
  it('opens an advising student with their advisor, status and recent activity', async () => {
    await User.updateOne({ _id: f.alice._id }, { isAdvisingActive: true });
    await User.updateOne({ _id: f.sara._id }, { assignedAdvisor: f.alice._id, workflowStatus: 'Draft' });
    await ActivityLog.create({
      student: f.sara._id,
      studentId: '64-12345',
      action: 'Advisor Assigned',
      scheduleVersion: 3,
      staffMember: f.coord._id,
      staffFullName: f.coord.fullName,
      staffEmail: f.coord.email,
      staffRole: 'Coordinator',
    });

    const res = await detail(f.sara._id, f.coord);
    assert.equal(res.status, 200);
    const { student } = res.body;
    assert.equal(student.fullName, 'Sara Student');
    assert.equal(student.studentId, '64-12345');
    assert.equal(student.studentType, 'Advising Student');
    assert.equal(student.assignedAdvisor.email, 'alice@guc.edu.eg');
    assert.equal(student.workflowStatus, 'Draft');
    assert.equal(student.accountStatus, 'Active');
    assert.equal(student.recentActivity.length, 1);
  });

  it('opens a normal student, who has no advisor', async () => {
    const res = await detail(f.nour._id, f.coord);
    assert.equal(res.status, 200);
    assert.equal(res.body.student.studentType, 'Normal Student');
    assert.equal(res.body.student.assignedAdvisor, null);
  });

  it('never exposes credentials', async () => {
    await User.updateOne({ _id: f.sara._id }, { resetPasswordOTP: '123456' });
    const res = await detail(f.sara._id, f.coord);
    const raw = JSON.stringify(res.body);
    assert.ok(!raw.includes('hashed-in-real-life') && !raw.includes('123456'));
  });

  it('lets the Administrator view but not assign advisors', async () => {
    assert.equal((await detail(f.sara._id, f.coord)).body.permissions.canAssignAdvisor, true);
    const asAdmin = await detail(f.sara._id, f.admin);
    assert.equal(asAdmin.status, 200);
    assert.equal(asAdmin.body.permissions.canAssignAdvisor, false);
  });

  it('shows deactivated students as Inactive instead of hiding them', async () => {
    await User.updateOne({ _id: f.nour._id }, { isActive: false });
    const res = await detail(f.nour._id, f.coord);
    assert.equal(res.status, 200);
    assert.equal(res.body.student.accountStatus, 'Inactive');
  });

  it('is restricted to Coordinator and Administrator', async () => {
    assert.equal((await detail(f.sara._id, f.alice)).status, 403);
    assert.equal((await detail(f.sara._id, f.nour)).status, 403);
    assert.equal((await detail(f.sara._id)).status, 401);
  });

  it('rejects malformed ids and ids that are not students', async () => {
    assert.equal((await detail('nope', f.coord)).status, 400);
    assert.equal((await detail(f.alice._id, f.coord)).status, 404, 'staff are not students');
    assert.equal((await detail('64b7f0f0f0f0f0f0f0f0f0f0', f.coord)).status, 404);
  });
});
