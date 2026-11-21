import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import app from '../server.js';
import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import { duplicateTermValues } from '../../client/src/components/admin/duplicateTerm.js';
import { validateTerm } from '../services/academicTermService.js';

test('duplicate calendar advances dates and academic year without copying identity or current status', () => {
  const source = { name: 'Winter 2024', academicYear: '2024/2025', season: 'Winter', isCurrent: true, _id: 'source',
    termStartDate: '2024-02-01', termEndDate: '2024-05-31', teachingStartDate: '2024-02-29', teachingEndDate: '2024-05-15', advisingDeadline: '2024-02-29T12:30:00Z', normalStudentSwapDeadline: '2024-03-01T12:30:00Z' };
  const copy = duplicateTermValues(source);
  assert.equal(copy.name, 'Winter 2025'); assert.equal(copy.academicYear, '2025/2026');
  assert.equal(copy.teachingStartDate, '2025-02-28T00:00:00.000Z');
  assert.equal(copy.advisingDeadline, '2025-02-28T12:30:00.000Z');
  assert.equal(copy.isCurrent, undefined); assert.equal(copy._id, undefined);
  assert.doesNotThrow(() => validateTerm(copy));
});

test('term management pins current before pagination, filters calendars and guards deletion', async () => {
  const database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'term-management-only';
  let server;
  try {
    await mongoose.connect(database.getUri());
    await Promise.all(Object.values(mongoose.models).map(Model => Model.init()));
    const admin = await User.create({ fullName: 'Term Admin', email: 'term-admin@guc.edu.eg', password: 'test', role: 'Administrator' });
    const coordinator = await User.create({ fullName: 'Term Coordinator', email: 'term-coord@guc.edu.eg', password: 'test', role: 'Coordinator' });
    server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/academic-terms`;
    async function request(path = '', method = 'GET', body, actor = admin) {
      const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt.sign({ id: String(actor._id) }, process.env.JWT_SECRET)}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: response.status, body: response.status === 204 ? null : await response.json() };
    }
    function calendar(name, offset) {
      const date = days => new Date(Date.now() + (offset + days) * 86400000).toISOString();
      const year = new Date(date(0)).getUTCFullYear();
      return { name, season: 'Winter', academicYear: `${year}/${year + 1}`, termStartDate: date(0), termEndDate: date(60), teachingStartDate: date(2), teachingEndDate: date(50), advisingDeadline: date(10), normalStudentSwapDeadline: date(20) };
    }
    const current = await AcademicTerm.create({ ...calendar('Current', -20), isCurrent: true });
    const future = (await request('', 'POST', calendar('Future', 100))).body;
    await request('', 'POST', calendar('Later', 500));
    const past = await AcademicTerm.create(calendar('Past', -100));
    const first = await request('?limit=1');
    assert.equal(first.body.items[0]._id, String(current._id)); assert.equal(first.body.total, 4);
    assert.ok(first.body.academicYears.length); assert.ok(first.body.serverNow);
    assert.equal((await request('?status=Upcoming')).body.total, 2);
    assert.equal((await request('?status=Current')).body.total, 1);
    assert.equal((await request('?status=Past')).body.total, 1);
    assert.equal((await request('?status=unknown')).status, 400);
    const combined = await request(`?status=Upcoming&season=Winter&academicYear=${encodeURIComponent(future.academicYear)}&search=Future`);
    assert.equal(combined.body.total, 1); assert.equal(combined.body.items[0]._id, future._id);
    assert.equal((await request(`/${future._id}`, 'DELETE', { updatedAt: future.updatedAt }, coordinator)).status, 403);
    assert.equal((await request(`/${current._id}`, 'DELETE', { updatedAt: current.updatedAt })).status, 409);
    assert.equal((await request(`/${past._id}`, 'DELETE', { updatedAt: past.updatedAt })).status, 409);
    assert.equal((await request(`/${future._id}`, 'DELETE', { updatedAt: '2000-01-01T00:00:00Z' })).status, 409);
    const schedule = await Schedule.create({ student: coordinator._id, term: future._id, scheduleType: 'Standard', allowedCreditHours: 34 });
    assert.equal((await request(`/${future._id}`, 'DELETE', { updatedAt: future.updatedAt })).status, 409);
    await Schedule.deleteOne({ _id: schedule._id });
    await User.updateOne({ _id: coordinator._id }, { probationAssessmentTerm: future._id });
    assert.equal((await request(`/${future._id}`, 'DELETE', { updatedAt: future.updatedAt })).status, 409);
    await User.updateOne({ _id: coordinator._id }, { probationAssessmentTerm: null });
    assert.equal((await request(`/${future._id}`, 'DELETE', { updatedAt: future.updatedAt })).status, 204);
    assert.equal(await AcademicTerm.findById(future._id), null);
    const copy = await request('', 'POST', duplicateTermValues(current));
    assert.equal(copy.status, 201, JSON.stringify(copy.body)); assert.equal(copy.body.isCurrent, false);
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect(); await database.stop();
    if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret;
  }
});
