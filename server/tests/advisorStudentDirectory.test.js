import { test } from 'node:test';
import assert from 'node:assert/strict';
import User from '../models/User.js';
import mongoose from 'mongoose';
import { listPendingRequestTypes } from '../services/pendingRequestFilterService.js';
import { startTestApp, seed } from './helpers/testApp.js';
import { listStudents } from '../services/advisorStudentDirectoryService.js';

test('Req 50 lists all advising students by default and filters my students only when requested', async () => {
  const app = await startTestApp();
  try {
    const fixtures = await seed();
    await User.updateOne({ _id: fixtures.sara._id }, { $set: { assignedAdvisor: fixtures.alice._id } });
    const other = await fixtures.makeUser({ fullName: 'Other Student', email: 'other@student.guc.edu.eg', role: 'Advising Student', assignedAdvisor: fixtures.bob._id });
    const unassigned = await fixtures.makeUser({ fullName: 'Unassigned Student', email: 'unassigned@student.guc.edu.eg', role: 'Advising Student' });
    for (const query of [{}, { advisorId: 'all' }]) {
      const result = await listStudents(fixtures.alice._id, query);
      assert.equal(result.total, 3);
      assert.ok(result.items.some(student => String(student._id) === String(other._id)));
      assert.ok(result.items.some(student => String(student._id) === String(unassigned._id)));
      assert.ok(result.items.every(student => student.role === 'Advising Student'));
    }
    const mine = await listStudents(fixtures.alice._id, { advisorId: 'me' });
    assert.equal(mine.total, 1);
    assert.equal(String(mine.items[0]._id), String(fixtures.sara._id));
    await User.updateOne({ _id: fixtures.sara._id }, { $set: { workflowStatus: 'Ready for Student Review' } });
    const ready = await listStudents(fixtures.alice._id, { workflowStatus: 'Ready for Student Review' });
    assert.equal(ready.total, 1);
    assert.equal(String(ready.items[0]._id), String(fixtures.sara._id));
    await assert.rejects(listStudents(fixtures.alice._id, { workflowStatus: 'Completed' }), /workflow status/);
    await assert.rejects(listStudents(fixtures.alice._id, { advisorId: 'invalid' }), /Invalid advisor/);
    const requests = mongoose.connection.db.collection('newtestrequests');
    await requests.insertMany([
      { student: fixtures.sara._id, requestType: 'New request category', status: 'Pending' },
      { student: other._id, requestType: 'New request category', status: 'Approved' },
    ]);
    const types = await listPendingRequestTypes();
    const category = types.find(type => type.label === 'New request category');
    assert.ok(category, 'new database request types are discovered');
    const matching = await listStudents(fixtures.alice._id, { pendingRequestType: category.value });
    assert.equal(matching.total, 1);
    assert.equal(String(matching.items[0]._id), String(fixtures.sara._id));
    assert.equal((await listStudents(fixtures.alice._id, { pendingRequestType: category.value, advisorId: String(fixtures.bob._id) })).total, 0);
    await requests.updateMany({}, { $set: { status: 'Approved' } });
    assert.equal((await listStudents(fixtures.alice._id, { pendingRequestType: category.value })).total, 0);
  } finally { await app.stop(); }
});
