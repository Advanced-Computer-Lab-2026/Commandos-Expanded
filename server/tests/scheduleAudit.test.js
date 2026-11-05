import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../server.js';
import User from '../models/User.js';
import ActivityLog from '../models/ActivityLog.js';

const SECRET = 'schedule-audit-test-secret';
const environmentSecret = process.env.JWT_SECRET;
let database, server, base, users;

before(async () => {
  process.env.JWT_SECRET = SECRET;
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri());
  await Promise.all([User.init(), ActivityLog.init()]);

  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api/schedule-audit`;
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), ActivityLog.deleteMany({})]);
  const createUser = (fullName, role, email) => User.create({ fullName, role, email, password: 'test-password' });
  const [coordinator, admin, advisor, student] = await Promise.all([
    createUser('Cora Coordinator', 'Coordinator', 'cora@guc.edu.eg'),
    createUser('Adam Administrator', 'Administrator', 'adam@guc.edu.eg'),
    createUser('Avery Advisor', 'Advisor', 'avery@guc.edu.eg'),
    User.create({ fullName: 'Sam Student', email: 'sam@student.guc.edu.eg', role: 'Advising Student', studentId: '64-12345', password: 'test-password' }),
  ]);
  users = { coordinator, admin, advisor, student };

  const entries = [
    { action: 'Schedule Updated', actionDate: '2026-03-09T23:59:59.999Z', scheduleVersion: 1 },
    { action: 'Marked Ready for Student Review', actionDate: '2026-03-10T00:00:00.000Z', scheduleVersion: 2 },
    { action: 'Schedule Updated', actionDate: '2026-03-10T23:59:59.999Z', scheduleVersion: 3, metadata: { newGroup: 'G14' } },
    { action: 'Schedule Processed', actionDate: '2026-03-11T00:00:00.000Z', scheduleVersion: 4 },
  ];
  await ActivityLog.insertMany(entries.map(entry => ({
    student: student._id,
    studentId: '64-12345',
    staffMember: coordinator._id,
    staffFullName: coordinator.fullName,
    staffEmail: coordinator.email,
    staffRole: coordinator.role,
    ...entry,
  })));
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  if (database) await database.stop();
  if (environmentSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = environmentSecret;
});

async function request(actor, query = '') {
  const response = await fetch(base + query, {
    headers: actor ? { Authorization: `Bearer ${jwt.sign({}, SECRET, { subject: String(actor._id) })}` } : {},
  });
  return { status: response.status, body: await response.json(), headers: response.headers };
}

test('schedule audit is limited to coordinators and administrators and returns stored action options', async () => {
  assert.equal((await request(null)).status, 401);
  for (const actor of [users.advisor, users.student]) assert.equal((await request(actor)).status, 403);

  for (const actor of [users.coordinator, users.admin]) {
    const result = await request(actor);
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('cache-control'), 'no-store');
    assert.deepEqual(result.body.actions, ActivityLog.schema.path('action').enumValues);
    assert.equal(result.body.total, 4);
    assert.equal(result.body.items[0].user.name, 'Cora Coordinator');
    assert.equal(result.body.items[0].user.role, 'Coordinator');
    assert.equal(result.body.items[0].relatedEntity.name, 'Sam Student');
    assert.equal(result.body.items[0].relatedEntity.identifier, '64-12345');
  }
});

test('action, start-date, end-date, combined filters and inclusive calendar-day boundaries work', async () => {
  const coordinator = users.coordinator;
  const start = await request(coordinator, '?startDate=2026-03-10');
  assert.equal(start.body.total, 3);
  assert.equal(start.body.items.at(-1).action, 'Marked Ready for Student Review');
  assert.equal(start.body.items.at(-1).actionDate, '2026-03-10T00:00:00.000Z');

  const end = await request(coordinator, '?endDate=2026-03-10');
  assert.equal(end.body.total, 3);
  assert.equal(end.body.items[0].actionDate, '2026-03-10T23:59:59.999Z');
  assert.equal(end.body.items.at(-1).actionDate, '2026-03-09T23:59:59.999Z');

  const action = await request(coordinator, '?action=Schedule%20Updated');
  assert.equal(action.body.total, 2);

  const combined = await request(coordinator, '?action=Schedule%20Updated&startDate=2026-03-10&endDate=2026-03-10');
  assert.equal(combined.body.total, 1);
  assert.equal(combined.body.items[0].actionDate, '2026-03-10T23:59:59.999Z');
  assert.match(combined.body.items[0].description, /G14/);
});

test('pagination returns accurate totals and sorts newest first', async () => {
  const first = await request(users.admin, '?page=1&limit=2');
  const second = await request(users.admin, '?page=2&limit=2');
  assert.equal(first.body.total, 4);
  assert.equal(first.body.page, 1);
  assert.equal(first.body.items.length, 2);
  assert.equal(first.body.items[0].actionDate, '2026-03-11T00:00:00.000Z');
  assert.equal(second.body.page, 2);
  assert.equal(second.body.items.length, 2);
  assert.equal(second.body.items[0].actionDate, '2026-03-10T00:00:00.000Z');
});

test('invalid actions, dates, ranges and pagination are rejected', async () => {
  for (const query of [
    '?action=Not%20An%20Action',
    '?startDate=2026-02-30',
    '?endDate=March%2010',
    '?startDate=2026-03-11&endDate=2026-03-10',
    '?page=0',
    '?limit=101',
  ]) {
    assert.equal((await request(users.coordinator, query)).status, 400, query);
  }
});
