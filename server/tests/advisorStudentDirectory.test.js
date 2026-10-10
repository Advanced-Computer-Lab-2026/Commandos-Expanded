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
    await User.updateOne({ _id: fixtures.alice._id }, { $set: { isAdvisingActive: true } });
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
    const requests = mongoose.connection.db.collection('slotchangerequests');
    await requests.insertMany([
      { student: fixtures.sara._id, status: 'Pending' },
      { student: other._id, status: 'Approved' },
    ]);
    const types = await listPendingRequestTypes();
    assert.deepEqual(types, ['None', 'Slot Change', 'Mandatory-Course Removal', 'Extra Hours', 'Graduation Plan Approval', 'Exit Exam'].map(label => ({ value: label, label })));
    await mongoose.connection.db.collection('newtestrequests').insertOne({ student: unassigned._id, requestType: 'New request category', status: 'Pending' });
    assert.deepEqual(await listPendingRequestTypes(), types, 'unrelated requests do not add filter options');
    await assert.rejects(listStudents(fixtures.alice._id, { pendingRequestType: 'New request category' }), /Invalid pending request type/);
    await assert.rejects(listStudents(fixtures.alice._id, { pendingRequestType: 'Schedule swap' }), /Invalid pending request type/);
    const category = types.find(type => type.label === 'Slot Change');
    const noRequests = await listStudents(fixtures.alice._id, { pendingRequestType: 'None' });
    assert.equal(noRequests.total, 2);
    assert.ok(noRequests.items.every(student => String(student._id) !== String(fixtures.sara._id)));
    const matching = await listStudents(fixtures.alice._id, { pendingRequestType: category.value });
    assert.equal(matching.total, 1);
    assert.equal(String(matching.items[0]._id), String(fixtures.sara._id));
    await User.updateOne({ _id: fixtures.sara._id }, { $set: { advisingReasons: ['Probation'] } });
    const combined = { advisorId: String(fixtures.alice._id), major: 'CS', advisingReason: 'Probation', workflowStatus: 'Ready for Student Review', pendingRequestType: category.value };
    for (const viewer of [fixtures.alice, fixtures.coord]) {
      const response = await app.call('GET', `/advisor-students?${new URLSearchParams(combined)}`, viewer);
      assert.equal(response.status, 200);
      assert.equal(response.body.total, 1);
      assert.equal(String(response.body.items[0]._id), String(fixtures.sara._id));
      const options = await app.call('GET', '/advisor-students/request-types', viewer);
      assert.equal(options.status, 200);
      assert.deepEqual(options.body.items, types);
    }
    for (const viewer of [fixtures.sara, fixtures.nour, fixtures.admin]) {
      assert.equal((await app.call('GET', '/advisor-students', viewer)).status, 403);
      assert.equal((await app.call('GET', '/advisor-students/request-types', viewer)).status, 403);
    }
    assert.equal((await listStudents(fixtures.alice._id, { search: '.*' })).total, 0, 'search uses literal text');
    await User.updateOne({ _id: other._id }, { $set: { workflowStatus: 'Processed' } });
    await User.updateOne({ _id: unassigned._id }, { $set: { workflowStatus: 'Reopened' } });
    assert.equal((await listStudents(fixtures.alice._id, { workflowStatus: 'Processed' })).total, 1);
    assert.equal((await listStudents(fixtures.alice._id, { workflowStatus: 'Reopened' })).total, 1);
    assert.equal((await listStudents(fixtures.alice._id, { pendingRequestType: category.value, advisorId: String(fixtures.bob._id) })).total, 0);
    await requests.updateMany({}, { $set: { status: 'Approved' } });
    assert.equal((await listStudents(fixtures.alice._id, { pendingRequestType: category.value })).total, 0);
    assert.equal((await listStudents(fixtures.alice._id, { pendingRequestType: 'None' })).total, 3);
    for (const [label, collection, pending, resolved] of [
      ['Mandatory-Course Removal', 'mandatoryremovalrequests', { status: 'Pending' }, { status: 'Rejected' }],
      ['Extra Hours', 'extrahoursrequests', { coordinatorDecision: 'Pending' }, { coordinatorDecision: 'Approved' }],
      ['Graduation Plan Approval', 'graduationplans', { status: 'Submitted' }, { status: 'Private Draft' }],
      ['Exit Exam', 'exitexamrequests', { status: 'Pending' }, { status: 'Approved' }],
    ]) {
      const collectionHandle = mongoose.connection.db.collection(collection);
      await collectionHandle.insertMany([
        { student: fixtures.sara._id, ...pending },
        { student: other._id, ...resolved },
      ]);
      const match = await listStudents(fixtures.alice._id, { pendingRequestType: label });
      assert.equal(match.total, 1, label);
      assert.equal(String(match.items[0]._id), String(fixtures.sara._id));
      assert.equal((await listStudents(fixtures.alice._id, { pendingRequestType: 'None' })).total, 2);
      await collectionHandle.updateMany({}, { $set: resolved });
      assert.equal((await listStudents(fixtures.alice._id, { pendingRequestType: label })).total, 0);
      assert.equal((await listStudents(fixtures.alice._id, { pendingRequestType: 'None' })).total, 3);
    }
  } finally { await app.stop(); }
});
