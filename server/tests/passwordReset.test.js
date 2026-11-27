import { test, before, after, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import nodemailer from 'nodemailer';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import express from 'express';
import { createAuthRouter } from '../routes/authRoutes.js';
import { adminErrorHandler } from '../middleware/adminErrorHandler.js';
import User from '../models/User.js';
import { issueResetCode, validateResetPassword } from '../services/passwordResetService.js';
import { passwordResetConfiguration } from '../services/passwordResetEmailService.js';
import { createResetLimiter } from '../middleware/passwordResetLimits.js';

let database, server, base, hash, sent, transportOptions, failMail = false;
let sequence = 0;
const oldPassword = 'Original-password!';
const newPassword = ' New-password-with-spaces ';
const configurationKeys = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM', 'RESET_OTP_SECRET', 'JWT_SECRET', 'EMAIL_RECIPIENT_ALLOWLIST'];
const originalEnvironment = Object.fromEntries(configurationKeys.map(key => [key, process.env[key]]));

before(async () => {
  Object.assign(process.env, { SMTP_HOST: 'smtp.example.test', SMTP_PORT: '587', SMTP_USER: 'test-user',
    SMTP_PASS: 'test-password', MAIL_FROM: 'GUC <no-reply@guc.edu.eg>', RESET_OTP_SECRET: 'test-reset-secret-with-more-than-32-bytes', JWT_SECRET: 'test-jwt-secret' });
  mock.method(nodemailer, 'createTransport', options => {
    transportOptions = options;
    return { close() {}, async sendMail(message) {
      if (failMail) throw new Error('Sensitive provider error');
      sent.push(message);
      return { accepted: [message.to], rejected: [] };
    } };
  });
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri());
  await User.init();
  hash = await bcrypt.hash(oldPassword, 4);
});
beforeEach(async () => {
  sent = []; failMail = false; await User.deleteMany({});
  const app = express();
  app.use(express.json());
  app.use('/api/auth', createAuthRouter());
  app.use(adminErrorHandler);
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
afterEach(async () => { if (server?.listening) await new Promise(resolve => server.close(resolve)); });
after(async () => {
  mock.restoreAll();
  await mongoose.disconnect();
  if (database) await database.stop();
  for (const key of configurationKeys) {
    if (originalEnvironment[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnvironment[key];
  }
});
async function account(role = 'Administrator', changes = {}) {
  const domain = role.includes('Student') ? 'student.guc.edu.eg' : 'guc.edu.eg';
  const values = { fullName: 'Reset Test', email: `reset${++sequence}@${domain}`, password: hash, role, ...changes };
  process.env.EMAIL_RECIPIENT_ALLOWLIST = [process.env.EMAIL_RECIPIENT_ALLOWLIST, values.email].filter(Boolean).join(',');
  return User.create(values);
}
async function call(path, body, token) {
  const response = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json(), headers: response.headers };
}
const request = email => call('/auth/password-reset/request', { email });
const confirm = (email, otp, overrides = {}) => call('/auth/password-reset/confirm', { email, otp, newPassword, confirmPassword: newPassword, ...overrides });
const code = () => sent.at(-1).text.match(/code is (\d{6})/)[1];
const metadata = id => User.findById(id).select('+resetPasswordOTP +resetPasswordChallenge +resetPasswordAttempts +resetPasswordExpires +resetPasswordLastSentAt +sessionVersion');

test('SMTP requires credentials, defaults to STARTTLS 587, supports TLS 465 and rejects port 25', () => {
  delete process.env.SMTP_PORT;
  assert.equal(passwordResetConfiguration().transport.port, 587);
  assert.equal(passwordResetConfiguration().transport.requireTLS, true);
  process.env.SMTP_PORT = '465';
  assert.equal(passwordResetConfiguration().transport.secure, true);
  for (const port of ['25', 'invalid', '0', '65536']) {
    process.env.SMTP_PORT = port;
    assert.throws(passwordResetConfiguration, error => error.status === 503);
  }
  process.env.SMTP_PORT = '587';
  const saved = process.env.SMTP_PASS;
  delete process.env.SMTP_PASS;
  assert.throws(passwordResetConfiguration, error => error.status === 503);
  process.env.SMTP_PASS = saved;
});

test('password validation preserves spaces and rejects short, mismatched and oversized UTF-8 passwords', () => {
  assert.doesNotThrow(() => validateResetPassword(newPassword, newPassword));
  assert.doesNotThrow(() => validateResetPassword('a'.repeat(72), 'a'.repeat(72)));
  for (const [value, confirmation] of [['short', 'short'], ['a'.repeat(73), 'a'.repeat(73)], ['🙂'.repeat(19), '🙂'.repeat(19)], [newPassword, 'different'], [null, null]]) {
    assert.throws(() => validateResetPassword(value, confirmation), error => error.status === 400);
  }
});

test('bounded limiter enforces its window, expiry and fail-closed capacity', () => {
  let now = 0;
  const consume = createResetLimiter({ limit: 2, windowMs: 1000, maxKeys: 2, clock: () => now });
  assert.equal(consume('a'), 0); assert.equal(consume('a'), 0); assert.equal(consume('a'), 1);
  assert.equal(consume('b'), 0); assert.equal(consume('c'), 1);
  now = 1001;
  assert.equal(consume('c'), 0); assert.equal(consume('a'), 0);
});

test('configuration errors are uniform and malformed inputs do not reach email delivery', async () => {
  const user = await account();
  for (const email of [null, { $ne: null }, 'bad@example.com', 'a@guc.edu.eg@', 'x'.repeat(255)]) {
    assert.equal((await request(email)).status, 400);
  }
  const saved = process.env.SMTP_PASS;
  delete process.env.SMTP_PASS;
  try {
    for (const email of [user.email, 'missing@guc.edu.eg']) {
      const result = await request(email);
      assert.equal(result.status, 503);
      assert.equal(result.headers.get('cache-control'), 'no-store');
    }
  } finally { process.env.SMTP_PASS = saved; }
  assert.equal(sent.length, 0);
});

test('excluded reset recipients receive the generic response without a mail attempt or code reservation', async () => {
  const user = await account('Advising Student');
  process.env.EMAIL_RECIPIENT_ALLOWLIST = 'enabled@guc.edu.eg';
  assert.equal((await request(user.email)).status, 202);
  assert.equal(sent.length, 0);
  const saved = await metadata(user._id);
  assert.equal(saved.resetPasswordChallenge, undefined);
  assert.equal(saved.resetPasswordLastSentAt, undefined);
});

test('every active role can reset; digest stays hidden; old and legacy sessions fail; new login works', async () => {
  // Direct service issuance here keeps the HTTP IP limiter available for abuse tests.
  for (const role of ['Administrator', 'Coordinator', 'Advisor', 'Normal Student', 'Advising Student']) {
    const user = await account(role);
    const token = (await call('/auth/login', { email: user.email, password: oldPassword })).body.token;
    const legacy = jwt.sign({}, process.env.JWT_SECRET, { subject: String(user._id) });
    await issueResetCode(user.email);
    const otp = code();
    const privateUser = await metadata(user._id);
    assert.match(privateUser.resetPasswordOTP, /^[a-f0-9]{64}$/);
    assert.notEqual(privateUser.resetPasswordOTP, otp);
    assert.ok(privateUser.resetPasswordExpires > new Date());
    const normal = (await User.findById(user._id)).toObject();
    for (const field of ['resetPasswordOTP', 'resetPasswordChallenge', 'resetPasswordAttempts', 'resetPasswordExpires', 'resetPasswordLastSentAt', 'sessionVersion']) assert.equal(normal[field], undefined);
    const result = await confirm(user.email, otp);
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('cache-control'), 'no-store');
    const updated = await metadata(user._id);
    assert.equal(updated.resetPasswordOTP, undefined);
    assert.equal(updated.resetPasswordChallenge, undefined);
    assert.equal(updated.sessionVersion, 1);
    assert.equal(await bcrypt.compare(newPassword, updated.password), true);
    assert.equal(bcrypt.getRounds(updated.password), 12);
    for (const previous of [token, legacy]) assert.equal((await call('/auth/me', undefined, previous)).status, 401);
    assert.equal((await call('/auth/login', { email: user.email, password: oldPassword })).status, 401);
    const login = await call('/auth/login', { email: user.email, password: newPassword });
    assert.equal(login.status, 200);
    assert.equal((await call('/auth/me', undefined, login.body.token)).status, 200);
    assert.equal((await confirm(user.email, otp)).status, 400);
  }
  assert.equal(transportOptions.port, 587);
  assert.equal(transportOptions.secure, false);
  assert.equal(transportOptions.requireTLS, true);
});

test('request responses do not disclose missing, inactive or invalid role-domain accounts', async () => {
  const active = await account();
  const inactive = await account('Advisor', { isActive: false });
  const invalid = await account('Advisor', { email: `invalid${++sequence}@student.guc.edu.eg` });
  const results = [];
  for (const email of [active.email.toUpperCase(), inactive.email, invalid.email, 'unknown@guc.edu.eg']) results.push(await request(email));
  for (const result of results) { assert.equal(result.status, 202); assert.deepEqual(result.body, results[0].body); }
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, active.email);
});

test('atomic cooldown prevents simultaneous sends; resend replaces the old challenge', async () => {
  const user = await account();
  await Promise.all([issueResetCode(user.email), issueResetCode(user.email), issueResetCode(user.email)]);
  assert.equal(sent.length, 1);
  const oldCode = code();
  const oldChallenge = (await metadata(user._id)).resetPasswordChallenge;
  await User.updateOne({ _id: user._id }, { $set: { resetPasswordLastSentAt: new Date(Date.now() - 61000) } });
  await issueResetCode(user.email);
  assert.equal(sent.length, 2);
  assert.notEqual((await metadata(user._id)).resetPasswordChallenge, oldChallenge);
  assert.notEqual(oldCode, code());
  assert.equal((await confirm(user.email, oldCode)).status, 400);
  assert.equal((await confirm(user.email, code())).status, 200);
});

test('five incorrect attempts exhaust a challenge, even under concurrency', async () => {
  const user = await account();
  await issueResetCode(user.email);
  const otp = code();
  const wrong = otp === '000000' ? '111111' : '000000';
  const results = await Promise.all(Array.from({ length: 5 }, () => confirm(user.email, wrong)));
  assert.ok(results.every(result => result.status === 400));
  assert.equal((await metadata(user._id)).resetPasswordAttempts, 5);
  assert.equal((await confirm(user.email, otp)).status, 400);
  assert.equal(await bcrypt.compare(oldPassword, (await metadata(user._id)).password), true);
});

test('expired and deactivated challenges cannot change a password', async () => {
  const user = await account();
  await issueResetCode(user.email);
  const otp = code();
  await User.updateOne({ _id: user._id }, { $set: { resetPasswordExpires: new Date(Date.now() - 1) } });
  assert.equal((await confirm(user.email, otp)).status, 400);
  await User.updateOne({ _id: user._id }, { $set: { resetPasswordExpires: new Date(Date.now() + 600000), isActive: false } });
  assert.equal((await confirm(user.email, otp)).status, 400);
});

test('simultaneous valid submissions consume a code exactly once', async () => {
  const user = await account();
  await issueResetCode(user.email);
  const results = await Promise.all([confirm(user.email, code()), confirm(user.email, code())]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 400]);
  assert.equal((await metadata(user._id)).sessionVersion, 1);
});

test('mail failure returns the same request response and clears only the reserved code', async () => {
  const user = await account();
  failMail = true;
  const logs = [];
  const log = mock.method(console, 'error', (...args) => logs.push(args.join(' ')));
  try {
    assert.equal((await request(user.email)).status, 202);
    const saved = await metadata(user._id);
    assert.equal(saved.resetPasswordOTP, undefined);
    assert.ok(saved.resetPasswordLastSentAt);
    assert.deepEqual(logs, ['Password reset email delivery failed.']);
  } finally { log.mock.restore(); }
});

test('the email limit silently suppresses the fourth request without replacing the third code', async () => {
  const user = await account();
  for (let attempt = 0; attempt < 4; attempt++) {
    await User.updateOne({ _id: user._id }, { $set: { resetPasswordLastSentAt: new Date(Date.now() - 61000) } });
    assert.equal((await request(user.email)).status, 202);
  }
  assert.equal(sent.length, 3);
  assert.equal((await confirm(user.email, code())).status, 200);
});

test('request and confirmation IP limits return 429 and Retry-After', async () => {
  // Earlier requests count too; repeatedly exercise each endpoint until limited.
  for (const endpoint of ['request', 'confirm']) {
    let result;
    for (let attempt = 0; attempt < 21; attempt++) {
      result = await call(`/auth/password-reset/${endpoint}`, { email: `abuse${attempt}@guc.edu.eg`, otp: '000000', newPassword, confirmPassword: newPassword });
      if (result.status === 429) break;
    }
    assert.equal(result.status, 429);
    assert.ok(Number(result.headers.get('retry-after')) > 0);
    assert.equal(result.headers.get('cache-control'), 'no-store');
  }
});
