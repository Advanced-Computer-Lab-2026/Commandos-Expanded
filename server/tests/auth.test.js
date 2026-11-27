import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import app from '../server.js';
import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';

// Exercise HTTP routes and real bcrypt/JWT behavior without touching MongoDB.
let server, base, passwordHash;
let users = [];
const originalSecret = process.env.JWT_SECRET;
const originalEmailAllowlist = process.env.EMAIL_RECIPIENT_ALLOWLIST;
const secret = 'offline-auth-tests-only';
const password = 'Login-test-password!';
const id = 'a'.repeat(24);

before(async () => {
  process.env.EMAIL_RECIPIENT_ALLOWLIST = 'test@guc.edu.eg,test@student.guc.edu.eg';
  process.env.JWT_SECRET = secret;
  passwordHash = await bcrypt.hash(password, 4);
  mock.method(AcademicTerm, 'findOne', () => ({ select: () => ({ lean: async () => null }) }));
  mock.method(AcademicTerm, 'find', () => ({ lean: async () => [] }));
  mock.method(User, 'findOne', query => ({ select: async () => users.find(user => user.email === query.email) || null }));
  mock.method(User, 'findById', userId => ({ select: () => {
    const user = users.find(user => user._id === userId) || null;
    const query = Promise.resolve(user);
    query.populate = async () => user ? { ...user, toObject: () => ({ ...user }) } : null;
    return query;
  } }));
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  mock.restoreAll();
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
  if (originalEmailAllowlist === undefined) delete process.env.EMAIL_RECIPIENT_ALLOWLIST;
  else process.env.EMAIL_RECIPIENT_ALLOWLIST = originalEmailAllowlist;
  if (server?.listening) await new Promise(resolve => server.close(resolve));
});

function account(role = 'Administrator', changes = {}) {
  const domain = role.includes('Student') ? 'student.guc.edu.eg' : 'guc.edu.eg';
  return { _id: id, fullName: 'Test Account', email: `test@${domain}`, role,
    password: passwordHash, isActive: true,
    resetPasswordOTP: 'secret-otp', calendarSync: { accessToken: 'secret-token' }, ...changes };
}

test('opted-in probation student receives a warning on each successful login only', async () => {
  const keys = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_PORT', 'MAIL_FROM'];
  const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  Object.assign(process.env, { SMTP_HOST: 'smtp.test.invalid', SMTP_USER: 'test', SMTP_PASS: 'test', SMTP_PORT: '587', MAIL_FROM: 'test@guc.edu.eg' });
  const sent = [];
  const transport = mock.method(nodemailer, 'createTransport', () => ({ sendMail: async message => { sent.push(message); return { accepted: [message.to], rejected: [] }; }, close() {} }));
  try {
    users = [account('Advising Student', { probationEmailOnLogin: true, consecutiveProbationCount: 2, academicStanding: 'Probation', gpa: 3.9 })];
    for (let i = 0; i < 2; i++) assert.equal((await call('/auth/login', { email: users[0].email, password })).status, 200);
    assert.equal(sent.length, 2);
    assert(sent.every(message => message.to === users[0].email && message.text.includes('termination')));
    assert.equal((await call('/auth/login', { email: users[0].email, password: 'wrong' })).status, 401);
    assert.equal(sent.length, 2);
    users[0].probationEmailOnLogin = false;
    assert.equal((await call('/auth/login', { email: users[0].email, password })).status, 200);
    assert.equal(sent.length, 2);
    users[0].probationEmailOnLogin = true; users[0].consecutiveProbationCount = 1;
    assert.equal((await call('/auth/login', { email: users[0].email, password })).status, 200);
    assert.equal(sent.length, 2);
    users[0].consecutiveProbationCount = 2;
    transport.mock.restore();
    const failure = mock.method(nodemailer, 'createTransport', () => ({ sendMail: async () => { throw Error('SMTP unavailable'); }, close() {} }));
    try { assert.equal((await call('/auth/login', { email: users[0].email, password })).status, 200); }
    finally { failure.mock.restore(); }
  } finally {
    transport.mock.restore();
    for (const key of keys) if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key];
  }
});

async function call(path, body, token) {
  const response = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json(), headers: response.headers };
}

for (const role of ['Administrator', 'Coordinator', 'Advisor', 'Normal Student', 'Advising Student']) {
  test(`active ${role} logs in and restores a safe session`, async () => {
    users = [account(role)];
    const result = await call('/auth/login', { email: `  ${users[0].email.toUpperCase()}  `, password });
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('cache-control'), 'no-store');
    const claims = jwt.verify(result.body.token, secret, { algorithms: ['HS256'] });
    assert.equal(claims.sub, id);
    assert.equal(claims.sessionVersion, 0);
    assert.equal(claims.exp - claims.iat, 8 * 60 * 60);
    assert.deepEqual(Object.keys(result.body.user).sort(), ['_id', 'email', 'fullName', 'isActive', 'role']);
    assert.equal(result.body.user.role, role);
    const session = await call('/auth/me', undefined, result.body.token);
    assert.equal(session.status, 200);
    assert.deepEqual(session.body.user, result.body.user);
    assert.equal(session.headers.get('cache-control'), 'no-store');
    assert.ok(!JSON.stringify(session.body).includes('secret-'));
    // Main's profile routes use verifyToken and the named asyncHandler export.
    // Tokens deliberately have no role claim: the API reloads the current user.
    assert.equal(claims.role, undefined);
    for (const path of ['/profile', '/profile/me']) {
      const profile = await call(path, undefined, result.body.token);
      assert.equal(profile.status, 200);
      assert.equal(profile.body.data.role, role);
      assert.equal(profile.body.data._id, id);
      assert.ok(!JSON.stringify(profile.body).includes('secret-'));
    }
    if (role !== 'Administrator') {
      assert.equal((await call('/academic-terms', undefined, result.body.token)).status, 403);
    }
  });
}

test('wrong password, unknown account, inactive account and wrong role domains have the same rejection', async () => {
  users = [account()];
  const badPassword = await call('/auth/login', { email: users[0].email, password: 'wrong' });
  const missing = await call('/auth/login', { email: 'missing@guc.edu.eg', password });
  users = [account('Administrator', { isActive: false })];
  const inactive = await call('/auth/login', { email: users[0].email, password });
  users = [account('Advisor', { email: 'test@student.guc.edu.eg' })];
  const badStaffDomain = await call('/auth/login', { email: users[0].email, password });
  users = [account('Normal Student', { email: 'test@guc.edu.eg' })];
  const badStudentDomain = await call('/auth/login', { email: users[0].email, password });
  users = [account('Unexpected Role')];
  const badRole = await call('/auth/login', { email: users[0].email, password });
  users = [account('Administrator', { email: 'test@guc.edu.eg@' })];
  const malformedIdentity = await call('/auth/login', { email: users[0].email, password });
  for (const result of [badPassword, missing, inactive, badStaffDomain, badStudentDomain, badRole, malformedIdentity]) {
    assert.equal(result.status, 401);
    assert.deepEqual(result.body, { message: 'Invalid email or password.' });
  }
});

test('removed advisors receive an access explanation only after verifying their password', async () => {
  users = [account('Advisor', { isAdvisingActive: false })];
  const wrong = await call('/auth/login', { email: users[0].email, password: 'wrong' });
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.body, { message: 'Invalid email or password.' });
  const removed = await call('/auth/login', { email: users[0].email, password });
  assert.equal(removed.status, 403);
  assert.deepEqual(removed.body, { message: 'Your advisor access has been removed. Contact a Coordinator to add you back to the advising roster.' });
  assert.equal(removed.body.token, undefined);
  users[0].isAdvisingActive = true;
  assert.equal((await call('/auth/login', { email: users[0].email, password })).status, 200);
});

test('malformed credentials are rejected before a database query', async () => {
  for (const body of [{}, { email: { $ne: null }, password }, { email: ' ', password },
    { email: 'test@guc.edu.eg', password: 1 }, { email: 'test@guc.edu.eg', password: '' },
    { email: 'x'.repeat(255), password }, { email: 'test@guc.edu.eg', password: 'x'.repeat(1025) }]) {
    assert.equal((await call('/auth/login', body)).status, 400);
  }
});

test('invalid, expired, missing and unsupported-algorithm tokens are rejected', async () => {
  users = [account()];
  const tokens = [undefined, 'invalid', jwt.sign({}, 'wrong-secret', { subject: id }),
    jwt.sign({}, secret, { subject: id, expiresIn: -1 }),
    jwt.sign({}, secret, { subject: id, algorithm: 'HS384' }),
    jwt.sign({}, secret, { subject: 'bad-id' })];
  for (const token of tokens) {
    for (const path of ['/auth/me', '/profile/me']) {
      assert.equal((await call(path, undefined, token)).status, 401);
    }
  }
});

test('existing sessions reload role and reject deactivated, removed or invalid-identity users', async () => {
  users = [account()];
  const token = (await call('/auth/login', { email: users[0].email, password })).body.token;
  users[0].role = 'Coordinator';
  assert.equal((await call('/auth/me', undefined, token)).body.user.role, 'Coordinator');
  assert.equal((await call('/academic-terms', undefined, token)).status, 403);
  users[0].isActive = false;
  assert.equal((await call('/auth/me', undefined, token)).status, 401);
  assert.equal((await call('/profile/me', undefined, token)).status, 401);
  users[0].isActive = true;
  users[0].email = 'test@student.guc.edu.eg';
  assert.equal((await call('/auth/me', undefined, token)).status, 401);
  users = [];
  assert.equal((await call('/auth/me', undefined, token)).status, 401);
});

test('missing signing configuration fails safely', async () => {
  delete process.env.JWT_SECRET;
  try {
    assert.equal((await call('/auth/login', { email: 'test@guc.edu.eg', password })).status, 503);
    assert.equal((await call('/auth/me', undefined, 'some-token')).status, 503);
  } finally { process.env.JWT_SECRET = secret; }
});

test('password reset invalidates both legacy and versioned tokens', async () => {
  users = [account()];
  const legacy = jwt.sign({}, secret, { subject: id });
  const current = (await call('/auth/login', { email: users[0].email, password })).body.token;
  assert.equal((await call('/auth/me', undefined, legacy)).status, 200);
  users[0].sessionVersion = 1;
  for (const token of [legacy, current]) assert.equal((await call('/auth/me', undefined, token)).status, 401);
  const renewed = (await call('/auth/login', { email: users[0].email, password })).body.token;
  assert.equal(jwt.verify(renewed, secret).sessionVersion, 1);
  assert.equal((await call('/auth/me', undefined, renewed)).status, 200);
});


test('removed advisor cannot log in or use existing sessions; re-add requires fresh login', async () => {
  users = [account('Advisor', { isAdvisingActive: true, sessionVersion: 0 })];
  const login = await call('/auth/login', { email: users[0].email, password });
  assert.equal(login.status, 200);
  users[0].isAdvisingActive = false;
  // A legacy removal without a version increment must still lose access immediately.
  for (const path of ['/auth/me', '/profile/me', '/advising/students']) assert.equal((await call(path, undefined, login.body.token)).status, 401);
  assert.equal((await call('/auth/login', { email: users[0].email, password })).status, 403);
  users[0].sessionVersion++;
  users[0].isAdvisingActive = true;
  assert.equal((await call('/auth/me', undefined, login.body.token)).status, 401);
  const fresh = await call('/auth/login', { email: users[0].email, password });
  assert.equal(fresh.status, 200);
  assert.equal((await call('/auth/me', undefined, fresh.body.token)).status, 200);
  users[0].isActive = false;
  assert.equal((await call('/auth/login', { email: users[0].email, password })).status, 401);
});
