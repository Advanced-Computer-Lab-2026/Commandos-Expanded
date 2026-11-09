import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import dns from 'node:dns';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import app from '../server.js';
import User from '../models/User.js';
import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import SwapRequest from '../models/SwapRequest.js';

test('MongoDB API persistence, relationships, access control and deadline enforcement', { timeout: 90000 }, async () => {
  assert.ok(process.env.MONGO_URI, 'Run from server with its configured environment.');
  dns.setServers(['8.8.8.8', '8.8.4.4']);
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  const tag = ('QA-' + randomUUID()).toUpperCase(), password = randomUUID(), ownedCourses = [], ownedTerms = [], ownedUsers = [], ownedSchedules = [], ownedSwaps = [];
  let server;
  try {
    await Promise.all([Course.init(), AcademicTerm.init(), User.init()]);
    const user = await User.create({ fullName: 'Temporary QA Administrator', email: tag.toLowerCase() + '@guc.edu.eg', password: await bcrypt.hash(password, 10), role: 'Administrator' });
    ownedUsers.push(user._id);
    server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const base = 'http://127.0.0.1:' + server.address().port + '/api';
    let token;
    async function request(path, method = 'GET', body) {
      const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: response.status, data: response.status === 204 ? null : await response.json() };
    }
    let result = await request('/auth/login', 'POST', { email: user.email, password });
    assert.equal(result.status, 200); token = result.data.token;
    const termInput = { name: tag, academicYear: '2026/2027', season: 'Winter', termStartDate: '2026-09-01', termEndDate: '2027-01-31', teachingStartDate: '2026-09-15', teachingEndDate: '2027-01-15', advisingDeadline: '2026-09-20T21:00:00Z', normalStudentSwapDeadline: '2026-09-30T21:00:00Z' };
    result = await request('/academic-terms', 'POST', termInput);
    assert.equal(result.status, 201, JSON.stringify(result.data));
    const termId = result.data._id; ownedTerms.push(termId);
    assert.ok(await AcademicTerm.findById(termId));
    assert.equal((await request('/academic-terms', 'POST', termInput)).status, 409);
    const originalTerm = result.data;
    result = await request('/academic-terms/' + termId, 'PATCH', { name: tag + ' edited', updatedAt: originalTerm.updatedAt });
    assert.equal(result.status, 200);
    assert.equal((await request('/academic-terms/' + termId)).data.name, tag + ' edited');
    assert.equal((await request('/academic-terms/' + termId, 'PATCH', { name: 'stale', updatedAt: originalTerm.updatedAt })).status, 409);
    const courseInput = { code: tag, name: 'QA Course', creditHours: 6, lectureHours: 2, tutorialHours: 2, labHours: 2, courseType: 'core', major: 'Both', faculty: 'MET', recommendedSemester: 1, offeringSeason: 'Winter', prerequisites: [] };
    result = await request('/course-catalogue', 'POST', courseInput);
    assert.equal(result.status, 201, JSON.stringify(result.data)); const first = result.data; ownedCourses.push(first._id);
    assert.ok(await Course.findById(first._id));
    assert.equal((await request('/course-catalogue', 'POST', courseInput)).status, 409);
    assert.equal((await request('/course-catalogue', 'POST', { ...courseInput, code: tag + ' BAD', prerequisites: ['a'.repeat(24)] })).status, 400);
    result = await request('/course-catalogue', 'POST', { ...courseInput, code: tag + ' SECOND', prerequisites: [first._id] });
    assert.equal(result.status, 201, JSON.stringify(result.data)); const second = result.data; ownedCourses.push(second._id);
    assert.equal(result.data.prerequisites[0].code, tag);
    assert.equal((await request('/course-catalogue/' + second._id)).data.prerequisites[0].code, first.code);
    assert.equal((await request('/course-catalogue/' + first._id, 'PATCH', { prerequisites: [second._id] })).status, 400);
    result = await request('/course-catalogue/' + first._id, 'PATCH', { code: tag + ' RENAMED', name: 'QA Edited', updatedAt: first.updatedAt });
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.equal((await request('/course-catalogue/' + first._id)).data.name, 'QA Edited');
    assert.deepEqual((await Course.findById(second._id)).prerequisiteCodes, [tag + ' RENAMED']);
    assert.equal((await request('/course-catalogue/' + first._id, 'PATCH', { name: 'stale', updatedAt: first.updatedAt })).status, 409);
    assert.equal((await request('/course-catalogue?search=' + tag + '&courseType=core')).data.total, 2);
    assert.equal((await request('/course-catalogue?search=' + tag + '&courseType=elective')).data.total, 0);
    assert.equal((await request('/course-catalogue/not-an-id')).status, 400);
    assert.equal((await request('/course-catalogue/' + 'a'.repeat(24))).status, 404);
    const blockedDeletion = await request('/course-catalogue/' + first._id, 'DELETE');
    assert.equal(blockedDeletion.status, 409);
    assert.match(blockedDeletion.data.message, /prerequisites.*Remove those references first/);
    result = await request('/course-catalogue/' + second._id, 'PATCH', { prerequisites: [], updatedAt: (await Course.findById(second._id)).updatedAt.toISOString() });
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.equal((await request('/course-catalogue/' + second._id, 'DELETE', { updatedAt: (await Course.findById(second._id)).updatedAt.toISOString() })).status, 204);
    assert.equal((await request('/course-catalogue/' + first._id, 'DELETE')).status, 204);
    assert.equal(await Course.findById(first._id), null);
    assert.equal(await Course.findById(second._id), null);
    assert.equal((await request('/course-catalogue?search=' + tag)).data.total, 0);
    // Use the models directly: deadlines must be enforced even without an HTTP handler.
    await assert.rejects(Schedule.create({ student: user._id, term: termId, scheduleType: 'Advising', allowedCreditHours: 34 }), { status: 409 });
    await assert.rejects(SwapRequest.create({ requesterStudent: user._id, term: termId, requesterGroup: 'G1', requesterSchedule: new mongoose.Types.ObjectId(), requesterCourseCodes: ['QA'], desiredGroups: ['G2'] }), { status: 409 });
    await assert.rejects(Schedule.insertMany([{ student: user._id, term: termId, scheduleType: 'Advising', allowedCreditHours: 34 }]), { status: 409 });
    await assert.rejects(SwapRequest.bulkWrite([{ insertOne: { document: { requesterStudent: user._id, term: termId, requesterGroup: 'G1', requesterSchedule: new mongoose.Types.ObjectId(), requesterCourseCodes: ['QA'], desiredGroups: ['G2'] } } }]), { status: 409 });
    // Reopening dates is immediately reflected by the model guards.
    const future = new Date(Date.now() + 86400000), past = new Date(Date.now() - 86400000);
    await AcademicTerm.updateOne({ _id: termId }, { $set: { advisingDeadline: future, normalStudentSwapDeadline: future } });
    const schedule = await Schedule.create({ student: user._id, term: termId, scheduleType: 'Advising', allowedCreditHours: 34 });
    ownedSchedules.push(schedule._id);
    const swap = await SwapRequest.create({ requesterStudent: user._id, term: termId, requesterGroup: 'G1', requesterSchedule: schedule._id, requesterCourseCodes: ['QA'], desiredGroups: ['G2'] });
    ownedSwaps.push(swap._id);
    await AcademicTerm.updateOne({ _id: termId }, { $set: { advisingDeadline: past, normalStudentSwapDeadline: past } });
    await assert.rejects(Schedule.updateOne({ _id: schedule._id }, { $set: { totalRegisteredHours: 6 } }), { status: 409 });
    await assert.rejects(Schedule.bulkWrite([{ updateOne: { filter: { _id: schedule._id }, update: { $set: { totalRegisteredHours: 6 } } } }]), { status: 409 });
    await assert.rejects(SwapRequest.findOneAndUpdate({ _id: swap._id }, { $set: { status: 'Completed' } }), { status: 409 });
    await SwapRequest.updateOne({ _id: swap._id }, { $set: { status: 'Withdrawn' } });
    assert.equal((await SwapRequest.findById(swap._id)).status, 'Withdrawn');
    await User.updateOne({ _id: user._id }, { $set: { role: 'Advisor' } });
    assert.equal((await request('/academic-terms')).status, 403);
    await User.updateOne({ _id: user._id }, { $set: { isActive: false } });
    assert.equal((await request('/course-catalogue')).status, 401);
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    // Exact IDs created by this run only. Never clear a collection or drop a database.
    for (const id of ownedSwaps) await SwapRequest.deleteOne({ _id: id });
    for (const id of ownedSchedules) await Schedule.deleteOne({ _id: id });
    for (const id of ownedCourses.reverse()) await Course.deleteOne({ _id: id });
    for (const id of ownedTerms) await AcademicTerm.deleteOne({ _id: id });
    for (const id of ownedUsers) await User.deleteOne({ _id: id });
    await mongoose.disconnect();
  }
});
