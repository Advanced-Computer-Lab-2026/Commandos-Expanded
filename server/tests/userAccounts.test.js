import { test, before, after, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import app from '../server.js';
import User from '../models/User.js';
import Schedule from '../models/Schedule.js';
import ActivityLog from '../models/ActivityLog.js';
import { seed } from './helpers/testApp.js';
import { issueResetCode } from '../services/passwordResetService.js';

let database, server, base, fixtures, hash, mails;
const password = 'Account-test-password!';
const environmentKeys = ['JWT_SECRET', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM', 'RESET_OTP_SECRET'];
const savedEnvironment = Object.fromEntries(environmentKeys.map(key => [key, process.env[key]]));

before(async () => {
  Object.assign(process.env, { JWT_SECRET: 'account-status-tests-secret', SMTP_HOST: 'smtp.example.test', SMTP_PORT: '587',
    SMTP_USER: 'test', SMTP_PASS: 'test', MAIL_FROM: 'test@example.test', RESET_OTP_SECRET: 'account-status-test-secret-at-least-32-bytes' });
  mock.method(nodemailer, 'createTransport', () => ({ close() {}, async sendMail(message) { mails.push(message); return { rejected: [] }; } }));
  database = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
  await mongoose.connect(database.getUri());
  await Promise.all([User.init(), Schedule.init()]);
  hash = await bcrypt.hash(password, 4);
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
beforeEach(async () => {
  mails = [];
  fixtures = await seed();
  await User.updateMany({}, { $set: { password: hash } });
  fixtures.secondAdmin = await User.create({ fullName: 'Other Administrator', email: 'other.admin@guc.edu.eg', role: 'Administrator', password: hash });
});
after(async () => {
  mock.restoreAll();
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  if (database) await database.stop();
  for (const key of environmentKeys) {
    if (savedEnvironment[key] === undefined) delete process.env[key]; else process.env[key] = savedEnvironment[key];
  }
});

function token(user, claims = {}) {
  return jwt.sign(claims, process.env.JWT_SECRET, { subject: String(user._id), expiresIn: '1h' });
}
async function call(method, path, user, body, bearer) {
  const response = await fetch(base + path, { method,
    headers: { 'Content-Type': 'application/json', ...((user || bearer) ? { Authorization: `Bearer ${bearer || token(user)}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json(), headers: response.headers };
}
async function statusBody(user, isActive) {
  const current = await User.findById(user._id);
  return { isActive, updatedAt: current.updatedAt.toISOString() };
}
const change = async (user, isActive) => call('PATCH', `/users/${user._id}/status`, fixtures.admin, await statusBody(user, isActive));

test('only administrators can list accounts or change status', async () => {
  await User.updateOne({ _id: fixtures.alice._id }, { $set: { isAdvisingActive: true } });
  assert.equal((await call('GET', '/users', null)).status, 401);
  const input = await statusBody(fixtures.sara, false);
  assert.equal((await call('PATCH', `/users/${fixtures.sara._id}/status`, null, input)).status, 401);
  for (const user of [fixtures.coord, fixtures.alice, fixtures.sara, fixtures.nour]) {
    assert.equal((await call('GET', '/users', user)).status, 403);
    assert.equal((await call('PATCH', `/users/${fixtures.sara._id}/status`, user, input)).status, 403);
  }
  assert.equal((await call('GET', '/users', fixtures.admin)).status, 200);
  assert.equal((await User.findById(fixtures.sara._id)).isActive, true);
});

test('account list searches, filters, paginates and returns only public fields', async () => {
  await issueResetCode(fixtures.sara.email);
  await change(fixtures.nour, false);
  const all = await call('GET', '/users?limit=2&page=2', fixtures.admin);
  assert.equal(all.status, 200); assert.equal(all.body.total, 7); assert.equal(all.body.items.length, 2);
  assert.equal(all.headers.get('cache-control'), 'no-store');
  for (const account of all.body.items) {
    assert.ok(Object.keys(account).every(key => ['_id', 'fullName', 'email', 'studentId', 'role', 'isActive', 'updatedAt'].includes(key)));
  }
  for (const search of ['Sara', fixtures.sara.email, fixtures.sara.studentId]) {
    const result = await call('GET', `/users?search=${encodeURIComponent(search)}`, fixtures.admin);
    assert.equal(result.body.items.length, 1); assert.equal(result.body.items[0]._id, String(fixtures.sara._id));
    assert.ok(!JSON.stringify(result.body).includes('resetPassword'));
  }
  const filtered = await call('GET', '/users?role=Normal%20Student&accountStatus=Inactive', fixtures.admin);
  assert.equal(filtered.body.items.length, 1); assert.equal(filtered.body.items[0]._id, String(fixtures.nour._id));
  assert.equal((await call('GET', '/users?search=%2E%2A', fixtures.admin)).body.total, 0);
  assert.equal((await call('GET', '/users?search=not-found', fixtures.admin)).body.total, 0);
  for (const query of ['role=Unknown', 'accountStatus=maybe', 'page=0', 'limit=101', 'search[$ne]=x']) {
    const response = await call('GET', `/users?${query}`, fixtures.admin);
    // Express uses a simple query parser: search[$ne] is an unused literal key, never a Mongo operator.
    assert.equal(response.status, query.startsWith('search[') ? 200 : 400);
  }
});

test('all five roles deactivate/reactivate; passwords and account data remain intact', async () => {
  for (const user of [fixtures.secondAdmin, fixtures.coord, fixtures.alice, fixtures.nour, fixtures.sara]) {
    const before = (await User.findById(user._id)).toObject();
    const deactivated = await change(user, false);
    assert.equal(deactivated.status, 200); assert.equal(deactivated.body.user.isActive, false);
    assert.equal(deactivated.headers.get('cache-control'), 'no-store');
    const disabled = await User.findById(user._id).select('+sessionVersion');
    assert.equal(disabled.sessionVersion, 1); assert.equal(disabled.password, before.password);
    const reactivated = await change(user, true);
    assert.equal(reactivated.status, 200); assert.equal(reactivated.body.user.isActive, true);
    const after = (await User.findById(user._id)).toObject();
    delete before.updatedAt; delete after.updatedAt;
    assert.deepEqual(after, before);
  }
});

test('self-deactivation is blocked and invalid updates cannot change accounts', async () => {
  assert.equal((await change(fixtures.admin, false)).status, 400);
  const input = await statusBody(fixtures.sara, false);
  for (const body of [{}, { ...input, isActive: 'false' }, { isActive: false }, { ...input, updatedAt: 'yesterday' },
    { ...input, updatedAt: '2026-02-30T00:00:00.000Z' }, { ...input, role: 'Administrator' }, null, []]) {
    assert.equal((await call('PATCH', `/users/${fixtures.sara._id}/status`, fixtures.admin, body)).status, 400);
  }
  assert.equal((await call('PATCH', '/users/bad-id/status', fixtures.admin, input)).status, 400);
  assert.equal((await call('PATCH', `/users/${new mongoose.Types.ObjectId()}/status`, fixtures.admin, input)).status, 404);
  assert.equal((await User.findById(fixtures.sara._id)).isActive, true);
});

test('stale updates reject, matching status is a no-op, concurrent transitions succeed once', async () => {
  const input = await statusBody(fixtures.sara, false);
  const noOp = await call('PATCH', `/users/${fixtures.sara._id}/status`, fixtures.admin, { ...input, isActive: true });
  assert.equal(noOp.status, 200); assert.equal(noOp.body.user.updatedAt, input.updatedAt);
  assert.equal((await User.findById(fixtures.sara._id).select('+sessionVersion')).sessionVersion, 0);
  const results = await Promise.all([1, 2].map(() => call('PATCH', `/users/${fixtures.sara._id}/status`, fixtures.admin, input)));
  assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
  const disabled = await User.findById(fixtures.sara._id).select('+sessionVersion');
  assert.equal(disabled.sessionVersion, 1);
  assert.equal((await call('PATCH', `/users/${fixtures.sara._id}/status`, fixtures.admin, { ...input, isActive: true })).status, 409);
  const again = await change(fixtures.sara, false);
  assert.equal(again.status, 200); assert.equal(again.body.user.updatedAt, disabled.updatedAt.toISOString());
  assert.equal((await User.findById(fixtures.sara._id).select('+sessionVersion')).sessionVersion, 1);
});

test('deactivation blocks login and sessions, cancels OTPs, and reactivation requires fresh login', async () => {
  const user = fixtures.sara;
  const login = await call('POST', '/auth/login', null, { email: user.email, password });
  const oldToken = login.body.token;
  const legacyToken = token(user);
  await issueResetCode(user.email);
  const code = mails.at(-1).text.match(/code is (\d{6})/)[1];
  const lastSentAt = (await User.findById(user._id).select('+resetPasswordLastSentAt')).resetPasswordLastSentAt;
  await change(user, false);
  assert.equal((await call('POST', '/auth/login', null, { email: user.email, password })).status, 401);
  for (const bearer of [oldToken, legacyToken]) assert.equal((await call('GET', '/auth/me', null, undefined, bearer)).status, 401);
  assert.equal((await call('POST', '/auth/password-reset/request', null, { email: user.email })).status, 202);
  assert.equal(mails.length, 1);
  const confirmBody = { email: user.email, otp: code, newPassword: 'New-test-password!', confirmPassword: 'New-test-password!' };
  assert.equal((await call('POST', '/auth/password-reset/confirm', null, confirmBody)).status, 400);
  const hidden = await User.findById(user._id).select('+resetPasswordOTP +resetPasswordChallenge +resetPasswordExpires +resetPasswordAttempts +resetPasswordLastSentAt');
  for (const field of ['resetPasswordOTP', 'resetPasswordChallenge', 'resetPasswordExpires']) assert.equal(hidden[field], undefined);
  assert.deepEqual(hidden.resetPasswordLastSentAt, lastSentAt);
  await change(user, true);
  for (const bearer of [oldToken, legacyToken]) assert.equal((await call('GET', '/auth/me', null, undefined, bearer)).status, 401);
  assert.equal((await call('POST', '/auth/password-reset/confirm', null, confirmBody)).status, 400);
  const renewed = await call('POST', '/auth/login', null, { email: user.email, password });
  assert.equal(renewed.status, 200);
  assert.equal((await call('GET', '/auth/me', null, undefined, renewed.body.token)).status, 200);
});

test('student academic data, assigned advisor, schedules and existing activity history are preserved', async () => {
  await User.updateOne({ _id: fixtures.sara._id }, { $set: { assignedAdvisor: fixtures.alice._id,
    completedCourses: [{ courseCode: 'CSEN 102', grade: 'A', creditHours: 6 }], gpa: 1.5, walletBalance: 123 } });
  await ActivityLog.create({ student: fixtures.sara._id, studentId: fixtures.sara.studentId, action: 'Advisor Assigned',
    scheduleVersion: 3, staffMember: fixtures.coord._id, staffFullName: fixtures.coord.fullName,
    staffEmail: fixtures.coord.email, staffRole: fixtures.coord.role });
  const academicBefore = (await User.findById(fixtures.sara._id)).toObject();
  const schedulesBefore = await Schedule.find().lean();
  const logsBefore = await ActivityLog.find().lean();
  await change(fixtures.sara, false);
  const details = await call('GET', `/student-details/${fixtures.sara._id}`, fixtures.admin);
  assert.equal(details.body.student.accountStatus, 'Inactive');
  assert.equal(details.body.student.assignedAdvisor.id, String(fixtures.alice._id));
  await change(fixtures.sara, true);
  const academicAfter = (await User.findById(fixtures.sara._id)).toObject();
  delete academicBefore.updatedAt; delete academicAfter.updatedAt;
  assert.deepEqual(academicAfter, academicBefore);
  assert.deepEqual(await Schedule.find().lean(), schedulesBefore);
  assert.deepEqual(await ActivityLog.find().lean(), logsBefore);
  const advisorBefore = (await User.findById(fixtures.alice._id)).toObject();
  await change(fixtures.alice, false);
  const advisorAfter = await User.findById(fixtures.alice._id);
  assert.equal(advisorAfter.isAdvisingActive, advisorBefore.isAdvisingActive);
  assert.equal(String((await User.findById(fixtures.sara._id)).assignedAdvisor), String(fixtures.alice._id));
});
