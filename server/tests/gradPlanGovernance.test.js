import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import GraduationPlan from '../models/GraduationPlan.js';
import User from '../models/User.js';
import { adminErrorHandler } from '../middleware/adminErrorHandler.js';
import gradPlanGovernanceRoutes from '../routes/gradPlanGovernanceRoutes.js';

process.env.JWT_SECRET = 'graduation-plan-test-secret';

let database;
let server;
let request;
let coordinator;
let advisor;
let otherAdvisor;

async function createUser(fullName, email, role) {
  return User.create({ fullName, email, role, password: 'test-password' });
}

function tokenFor(user) {
  return jwt.sign({ id: user.id }, process.env.JWT_SECRET);
}

before(async () => {
  database = await MongoMemoryServer.create();
  await mongoose.connect(database.getUri());

  [coordinator, advisor, otherAdvisor] = await Promise.all([
    createUser('Test Coordinator', 'coordinator@guc.edu.eg', 'Coordinator'),
    createUser('Test Advisor', 'advisor@guc.edu.eg', 'Advisor'),
    createUser('Other Advisor', 'other-advisor@guc.edu.eg', 'Advisor'),
  ]);
  const student = await User.create({
    fullName: 'Test Student',
    email: 'student@student.guc.edu.eg',
    role: 'Advising Student',
    password: 'test-password',
    studentId: '64-12345',
  });

  await GraduationPlan.create([
    { student, advisor, status: 'Private Draft' },
    { student, advisor, status: 'Submitted', submittedAt: new Date('2026-01-01') },
    { student, advisor, status: 'Accepted', submittedAt: new Date('2026-01-02') },
    { student, advisor, status: 'Rejected', submittedAt: new Date('2026-01-03') },
    { student, advisor: otherAdvisor, status: 'Private Draft' },
    { student, advisor: otherAdvisor, status: 'Submitted', submittedAt: new Date('2026-01-04') },
  ]);

  const app = express();
  app.use('/api/grad-plan-governance', gradPlanGovernanceRoutes);
  app.use(adminErrorHandler);
  server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/grad-plan-governance`;
  request = async (path, user, filters = {}) => {
    const query = new URLSearchParams(filters);
    const response = await fetch(`${baseUrl}${path}${query.size ? `?${query}` : ''}`, {
      headers: { Authorization: `Bearer ${tokenFor(user)}` },
    });
    return { status: response.status, body: await response.json() };
  };
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (mongoose.connection.readyState) await mongoose.disconnect();
  if (database) await database.stop();
});

test('coordinator filters each supported field and combines them against MongoDB records', async () => {
  const statusResult = await request('/submitted', coordinator, { status: 'Accepted' });
  assert.equal(statusResult.status, 200);
  assert.equal(statusResult.body.count, 1);
  assert.equal(statusResult.body.plans[0].status, 'Accepted');

  const advisorResult = await request('/submitted', coordinator, { advisorId: advisor.id });
  assert.equal(advisorResult.status, 200);
  assert.equal(advisorResult.body.count, 3);
  assert.ok(advisorResult.body.plans.every((plan) => plan.advisor._id === advisor.id));

  const fromResult = await request('/submitted', coordinator, { from: '2026-01-02' });
  assert.equal(fromResult.status, 200);
  assert.equal(fromResult.body.count, 3);
  assert.ok(fromResult.body.plans.every((plan) => plan.submittedAt >= '2026-01-02T00:00:00.000Z'));

  const toResult = await request('/submitted', coordinator, { to: '2026-01-02' });
  assert.equal(toResult.status, 200);
  assert.equal(toResult.body.count, 2);

  const combinedResult = await request('/submitted', coordinator, {
    status: 'Submitted',
    advisorId: advisor.id,
    from: '2026-01-01',
    to: '2026-01-01',
  });
  assert.equal(combinedResult.status, 200);
  assert.equal(combinedResult.body.count, 1);
  assert.equal(combinedResult.body.plans[0].status, 'Submitted');
  assert.equal(combinedResult.body.plans[0].advisor._id, advisor.id);

  const noMatchesResult = await request('/submitted', coordinator, {
    status: 'Accepted',
    advisorId: otherAdvisor.id,
  });
  assert.equal(noMatchesResult.status, 200);
  assert.equal(noMatchesResult.body.count, 0);

  const clearedResult = await request('/submitted', coordinator);
  assert.equal(clearedResult.status, 200);
  assert.equal(clearedResult.body.count, 4);
});

test('coordinator searches real student IDs and advisor names/emails safely', async () => {
  const exactStudentId = await request('/submitted', coordinator, { search: '64-12345' });
  assert.equal(exactStudentId.status, 200);
  assert.equal(exactStudentId.body.count, 4);
  assert.ok(exactStudentId.body.plans.every((plan) => plan.student.studentId === '64-12345'));

  const partialStudentId = await request('/submitted', coordinator, { search: '123' });
  assert.equal(partialStudentId.status, 200);
  assert.equal(partialStudentId.body.count, 4);

  const advisorName = await request('/submitted', coordinator, { search: 'Test Advisor' });
  assert.equal(advisorName.status, 200);
  assert.equal(advisorName.body.count, 3);

  const partialAdvisorName = await request('/submitted', coordinator, { search: 'advisor' });
  assert.equal(partialAdvisorName.status, 200);
  assert.equal(partialAdvisorName.body.count, 4);

  const advisorEmail = await request('/submitted', coordinator, { search: 'ADVISOR@GUC.EDU.EG' });
  assert.equal(advisorEmail.status, 200);
  assert.equal(advisorEmail.body.count, 4);

  const safelyEscapedSearch = await request('/submitted', coordinator, { search: '.*' });
  assert.equal(safelyEscapedSearch.status, 200);
  assert.equal(safelyEscapedSearch.body.count, 0);

  const noMatches = await request('/submitted', coordinator, { search: 'unknown person' });
  assert.equal(noMatches.status, 200);
  assert.equal(noMatches.body.count, 0);

  const combinedFiltersAndSearch = await request('/submitted', coordinator, {
    status: 'Submitted',
    advisorId: advisor.id,
    from: '2026-01-01',
    to: '2026-01-01',
    search: '64-12',
  });
  assert.equal(combinedFiltersAndSearch.status, 200);
  assert.equal(combinedFiltersAndSearch.body.count, 1);
  assert.equal(combinedFiltersAndSearch.body.plans[0].student.studentId, '64-12345');
  assert.equal(combinedFiltersAndSearch.body.plans[0].status, 'Submitted');

  const clearedSearch = await request('/submitted', coordinator);
  assert.equal(clearedSearch.status, 200);
  assert.equal(clearedSearch.body.count, 4);
  assert.ok(clearedSearch.body.plans.every((plan) => plan.status !== 'Private Draft'));
});

test('coordinator filters reject invalid values and never return Private Drafts', async () => {
  for (const filters of [
    { status: 'Private Draft' },
    { status: 'unknown' },
    { status: 'Submitted,Accepted' },
    { advisorId: 'not-an-object-id' },
    { advisorId: 'ffffffffffffffffffffffff' },
    { from: 'not-a-date' },
    { from: '2026-02-30' },
    { to: '2026-13-01' },
    { from: '2026-02-02', to: '2026-02-01' },
    { search: 'x'.repeat(121) },
  ]) {
    const result = await request('/submitted', coordinator, filters);
    assert.equal(result.status, 400, JSON.stringify(filters));
  }

  const byAdvisorResult = await request('/submitted', coordinator, { advisorId: advisor.id });
  assert.ok(byAdvisorResult.body.plans.every((plan) => plan.status !== 'Private Draft'));
});

test('coordinator advisor options come from MongoDB and are coordinator-only', async () => {
  const result = await request('/advisors', coordinator);
  assert.equal(result.status, 200);
  assert.deepEqual(
    result.body.advisors.map((item) => item._id).sort(),
    [advisor.id, otherAdvisor.id].sort(),
  );
  assert.equal((await request('/advisors', advisor)).status, 403);
});

test('Req 110 coordinator and advisor access boundaries remain unchanged', async () => {
  const coordinatorResult = await request('/submitted', coordinator);
  assert.equal(coordinatorResult.status, 200);
  const populatedPlan = coordinatorResult.body.plans.find((plan) => plan.advisor._id === advisor.id);
  assert.ok(populatedPlan);
  assert.equal(populatedPlan.student.studentId, '64-12345');
  assert.equal(populatedPlan.advisor.email, 'advisor@guc.edu.eg');
  assert.deepEqual(
    new Set(coordinatorResult.body.plans.map((plan) => plan.status)),
    new Set(['Submitted', 'Accepted', 'Rejected']),
  );
  assert.equal(coordinatorResult.body.plans.length, 4);

  const advisorSubmittedResult = await request('/submitted', advisor);
  assert.equal(advisorSubmittedResult.status, 200);
  assert.deepEqual(advisorSubmittedResult.body.plans.map((plan) => plan.status), ['Submitted']);
  assert.ok(advisorSubmittedResult.body.plans.every((plan) => plan.advisor._id === advisor.id));
  assert.equal((await request('/submitted', advisor, { status: 'Accepted' })).status, 403);

  const advisorOwnResult = await request('/my-submitted', advisor);
  assert.equal(advisorOwnResult.status, 200);
  assert.deepEqual(
    new Set(advisorOwnResult.body.plans.map((plan) => plan.status)),
    new Set(['Private Draft', 'Submitted', 'Accepted', 'Rejected']),
  );
  assert.ok(advisorOwnResult.body.plans.every((plan) => plan.advisor._id === advisor.id));

  const coordinatorOwnResult = await request('/my-submitted', coordinator);
  assert.equal(coordinatorOwnResult.status, 403);
});
