import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import ActivityLog from '../models/ActivityLog.js';
import User from '../models/User.js';
import { startTestApp, seed } from './helpers/testApp.js';

test('advisor overview scopes workload and recent actions to the authenticated advisor', async () => {
  const app = await startTestApp();
  try {
    const f = await seed();
    await User.updateMany({ _id: { $in: [f.alice._id, f.bob._id] } }, { $set: { isAdvisingActive: true } });
    await User.updateOne({ _id: f.sara._id }, { $set: { assignedAdvisor: f.alice._id } });
    await mongoose.connection.collection('academicterms').updateOne({ _id: f.schedule.term }, { $set: { isCurrent: true } });
    await mongoose.connection.collection('schedules').updateOne({ _id: f.schedule._id }, { $set: { status: 'Draft' } });
    await f.makeUser({ fullName: 'Other Student', email: 'other@student.guc.edu.eg', role: 'Advising Student', assignedAdvisor: f.bob._id });
    const entries = Array.from({ length: 7 }, (_, index) => ({
      student: f.sara._id, studentId: f.sara.studentId, action: 'Schedule Updated', scheduleVersion: index + 1,
      staffMember: f.alice._id, staffFullName: f.alice.fullName, staffEmail: f.alice.email,
      staffRole: 'Advisor', actionDate: new Date(Date.UTC(2026, 10, 20 + index)),
    }));
    await ActivityLog.insertMany([...entries, { ...entries[0], staffMember: f.bob._id, actionDate: new Date('2027-01-01') }]);
    assert.equal((await app.call('GET', '/advising-overview/advisor')).status, 401);
    for (const actor of [f.coord, f.admin, f.sara]) {
      assert.equal((await app.call('GET', '/advising-overview/advisor', actor)).status, 403);
    }
    const result = await app.call('GET', '/advising-overview/advisor', f.alice);
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.counts, { assigned: 1, needsPlanning: 1, changeRequests: 0, readyToProcess: 0 });
    assert.equal(result.body.attention[0]._id, String(f.sara._id));
    assert.equal(result.body.attention[0].workflowStatus, 'Draft');
    assert.equal(result.body.recentActions.length, 5);
    assert.equal(result.body.recentActions[0].actionDate, entries[6].actionDate.toISOString());
    assert.ok(result.body.recentActions.every(action => action.student.fullName === f.sara.fullName));
    assert.ok(result.body.recentActions.every(action => !action.student.email));
    const empty = await app.call('GET', '/advising-overview/advisor', f.bob);
    assert.equal(empty.body.counts.assigned, 1);
    await mongoose.connection.collection('academicterms').updateMany({}, { $set: { isCurrent: false } });
    const noTerm = await app.call('GET', '/advising-overview/advisor', f.alice);
    assert.equal(noTerm.status, 200);
    assert.equal(noTerm.body.term, null);
  } finally { await app.stop(); }
});
