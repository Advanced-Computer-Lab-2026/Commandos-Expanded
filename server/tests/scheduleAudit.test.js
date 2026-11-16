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
    { action: 'Schedule Updated', actionDate: '2026-03-09T21:59:59.999Z', scheduleVersion: 1 },
    { action: 'Marked Ready for Student Review', actionDate: '2026-03-09T22:00:00.000Z', scheduleVersion: 2 },
    { action: 'Schedule Updated', actionDate: '2026-03-10T21:59:59.999Z', scheduleVersion: 3, metadata: { newGroup: 'G14' } },
    { action: 'Schedule Processed', actionDate: '2026-03-10T22:00:00.000Z', scheduleVersion: 4 },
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
  const contentType = response.headers.get('content-type') || '';
  return {
    status: response.status,
    body: contentType.includes('application/json') ? await response.json() : await response.text(),
    headers: response.headers,
  };
}

test('schedule audit is limited to coordinators and administrators and returns stored action options', async () => {
  assert.equal((await request(null)).status, 401);
  for (const actor of [users.advisor, users.student]) {
    assert.equal((await request(actor)).status, 403);
    assert.equal((await request(actor, '/export')).status, 403);
  }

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
  assert.equal(start.body.items.at(-1).actionDate, '2026-03-09T22:00:00.000Z');

  const end = await request(coordinator, '?endDate=2026-03-10');
  assert.equal(end.body.total, 3);
  assert.equal(end.body.items[0].actionDate, '2026-03-10T21:59:59.999Z');
  assert.equal(end.body.items.at(-1).actionDate, '2026-03-09T21:59:59.999Z');

  const action = await request(coordinator, '?action=Schedule%20Updated');
  assert.equal(action.body.total, 2);

  const combined = await request(coordinator, '?action=Schedule%20Updated&startDate=2026-03-10&endDate=2026-03-10');
  assert.equal(combined.body.total, 1);
  assert.equal(combined.body.items[0].actionDate, '2026-03-10T21:59:59.999Z');
  assert.match(combined.body.items[0].description, /G14/);
});

test('search finds partial student IDs, staff names and GUC emails', async () => {
  const coordinator = users.coordinator;
  for (const search of ['123', 'cora coord', 'CORA@GUC']) {
    const result = await request(coordinator, `?search=${encodeURIComponent(search)}`);
    assert.equal(result.status, 200);
    assert.equal(result.body.total, 4, search);
    assert.ok(result.body.items.every(item =>
      item.relatedEntity.identifier === '64-12345'
      && item.user.email === 'cora@guc.edu.eg'
    ), search);
  }
  assert.equal((await request(coordinator, '?search=not-found')).body.total, 0);
});

test('search combines with action and date filters and keeps pagination totals accurate', async () => {
  const coordinator = users.coordinator;
  const combined = await request(coordinator, '?search=123&action=Schedule%20Updated&startDate=2026-03-10&endDate=2026-03-10');
  assert.equal(combined.body.total, 1);
  assert.equal(combined.body.items[0].action, 'Schedule Updated');
  assert.equal(combined.body.items[0].actionDate, '2026-03-10T21:59:59.999Z');

  const first = await request(coordinator, '?search=cora&limit=2&page=1');
  const second = await request(coordinator, '?search=cora&limit=2&page=2');
  assert.equal(first.body.total, 4);
  assert.equal(first.body.items.length, 2);
  assert.equal(second.body.total, 4);
  assert.equal(second.body.items.length, 2);
  assert.ok(new Date(first.body.items[0].actionDate) > new Date(second.body.items[0].actionDate));
});

test('pagination returns accurate totals and sorts newest first', async () => {
  const first = await request(users.admin, '?page=1&limit=2');
  const second = await request(users.admin, '?page=2&limit=2');
  assert.equal(first.body.total, 4);
  assert.equal(first.body.page, 1);
  assert.equal(first.body.items.length, 2);
  assert.equal(first.body.items[0].actionDate, '2026-03-10T22:00:00.000Z');
  assert.equal(second.body.page, 2);
  assert.equal(second.body.items.length, 2);
  assert.equal(second.body.items[0].actionDate, '2026-03-09T22:00:00.000Z');
});

test('invalid actions, dates, ranges and pagination are rejected', async () => {
  for (const query of [
    '?action=Not%20An%20Action',
    '?search=' + 'x'.repeat(201),
    '?startDate=2026-02-30',
    '?endDate=March%2010',
    '?startDate=2026-03-11&endDate=2026-03-10',
    '?page=0',
    '?limit=101',
  ]) {
    assert.equal((await request(users.coordinator, query)).status, 400, query);
  }
});

function parseCsv(csv) {
  const text = csv.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted && character === '"' && text[index + 1] === '"') {
      cell += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === ',' && !quoted) {
      row.push(cell);
      cell = '';
    } else if (character === '\r' && text[index + 1] === '\n' && !quoted) {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      index += 1;
    } else {
      cell += character;
    }
  }

  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

test('CSV export respects action, date, and search filters without limiting results to the current page', async () => {
  const queries = [
    '?action=Schedule%20Updated',
    '?startDate=2026-03-10',
    '?endDate=2026-03-10',
    '?search=123',
    '?search=cora',
    '?search=cora%40guc.edu.eg',
    '?action=Schedule%20Updated&startDate=2026-03-10&endDate=2026-03-10&search=123',
  ];

  for (const query of queries) {
    const [jsonResult, exportResult] = await Promise.all([
      request(users.coordinator, query + '&page=1&limit=2'),
      request(users.coordinator, `/export${query}&page=2&limit=1`),
    ]);
    assert.equal(exportResult.status, 200);
    assert.match(exportResult.headers.get('content-type'), /text\/csv/);
    assert.match(exportResult.headers.get('content-disposition'), /schedule-audit-history\.csv/);
    const rows = parseCsv(exportResult.body);
    assert.equal(rows.length - 1, jsonResult.body.total, query);
    assert.equal(rows[0].length, 11, query);
    assert.ok(rows.slice(1).every(row => !query.includes('action=') || row[0] === 'Schedule Updated'));

    const displayedItems = [...jsonResult.body.items];
    for (let page = 2; displayedItems.length < jsonResult.body.total; page += 1) {
      const nextPage = await request(users.coordinator, `${query}&page=${page}&limit=2`);
      displayedItems.push(...nextPage.body.items);
    }
    assert.deepEqual(rows.slice(1).map(row => [row[0], row[2], row[4], row[5], row[6], row[9]]),
      displayedItems.map(item => [
        item.action,
        item.relatedEntity.identifier,
        item.user.name,
        item.user.email,
        item.user.role,
        item.actionDate,
      ]), query);
  }
});

test('CSV export safely escapes special text and returns a header for empty results', async () => {
  await ActivityLog.updateOne(
    { action: 'Schedule Updated' },
    { $set: { staffFullName: '=HYPERLINK("https://example.test","open")', reopeningReason: 'Changed, "review"\ncontinued' } },
  );
  const exported = await request(users.admin, '/export');
  assert.equal(exported.status, 200);
  const rows = parseCsv(exported.body);
  assert.equal(rows[0].length, 11);
  const safeRow = rows.find(row => row[4].startsWith("'="));
  assert.ok(safeRow);
  assert.equal(safeRow[4], `'=HYPERLINK("https://example.test","open")`);
  assert.equal(safeRow[10], 'Changed, "review"\ncontinued');

  const empty = await request(users.admin, '/export?search=no-such-match');
  const emptyRows = parseCsv(empty.body);
  assert.equal(emptyRows.length, 1);
  assert.equal(emptyRows[0][0], 'Action');
});

test('CSV export includes every matching MongoDB record for large result sets', async () => {
  const entries = Array.from({ length: 225 }, (_, index) => ({
    student: users.student._id,
    studentId: users.student.studentId,
    action: 'Schedule Updated',
    scheduleVersion: index + 1,
    staffMember: users.coordinator._id,
    staffFullName: users.coordinator.fullName,
    staffEmail: users.coordinator.email,
    staffRole: users.coordinator.role,
    actionDate: new Date(Date.UTC(2026, 0, 1) + index * 1000),
  }));
  await ActivityLog.insertMany(entries);

  const result = await request(users.admin, '/export?action=Schedule%20Updated&search=123');
  assert.equal(result.status, 200);
  assert.equal(parseCsv(result.body).length - 1, 227);
});

test('date range and CSV include the displayed Cairo day across winter, summer and DST transition', async () => {
  for (const [day, start, end] of [
    ['2026-11-16', '2026-11-15T22:00:00.000Z', '2026-11-16T21:59:59.999Z'],
    ['2026-07-04', '2026-07-03T21:00:00.000Z', '2026-07-04T20:59:59.999Z'],
    ['2026-04-24', '2026-04-23T22:00:00.000Z', '2026-04-24T20:59:59.999Z'],
  ]) {
    const dates = [new Date(+new Date(start)-1), new Date(start), new Date(end), new Date(+new Date(end)+1)];
    const rows = await ActivityLog.insertMany(dates.map((actionDate, index) => ({
      student: users.student._id, studentId: '64-12345', staffMember: users.coordinator._id,
      staffFullName: 'Cora Coordinator', staffEmail: 'cora@guc.edu.eg', staffRole: 'Coordinator',
      action: 'Schedule Processed', actionDate, scheduleVersion: index+10,
    })));
    const query = `?startDate=${day}&endDate=${day}&action=Schedule%20Processed`;
    const result = await request(users.coordinator, query);
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.items.map(item => item.id).sort(), [String(rows[1]._id), String(rows[2]._id)].sort());
    const csv = await request(users.admin, '/export'+query);
    assert.ok(csv.body.includes(start)); assert.ok(csv.body.includes(end));
    assert.ok(!csv.body.includes(dates[0].toISOString())); assert.ok(!csv.body.includes(dates[3].toISOString()));
  }
});
