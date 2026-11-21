import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import Notification from '../models/Notification.js';
import GraduationPlan from '../models/GraduationPlan.js';
import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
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
  database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(database.getUri());
  await Notification.init();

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
    major: 'CS',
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
  app.use(express.json());
  app.use('/api/grad-plan-governance', gradPlanGovernanceRoutes);
  app.use(adminErrorHandler);
  server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/grad-plan-governance`;
  request = async (path, user, filters = {}, method = 'GET', body) => {
    const query = new URLSearchParams(filters);
    const response = await fetch(`${baseUrl}${path}${query.size ? `?${query}` : ''}`, {
      method,
      headers: {
        Authorization: `Bearer ${tokenFor(user)}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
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

test('coordinator combines repeated status and advisor values with a single Cairo submission date', async () => {
  const params = new URLSearchParams();
  ['Submitted', 'Accepted'].forEach(value => params.append('status', value));
  [advisor.id, otherAdvisor.id].forEach(value => params.append('advisorId', value));
  const multi = await request('/submitted?' + params, coordinator);
  assert.equal(multi.status, 200); assert.equal(multi.body.count, 3);
  params.set('submittedDate', '2026-01-02'); params.set('search', '64-12345');
  const exact = await request('/submitted?' + params, coordinator);
  assert.equal(exact.status, 200); assert.equal(exact.body.count, 1); assert.equal(exact.body.plans[0].status, 'Accepted');
  const student = await User.findOne({ studentId: '64-12345' });
  const late = await GraduationPlan.create({ student: student._id, advisor: advisor._id, status: 'Submitted', submittedAt: new Date('2026-01-04T23:30:00Z') });
  try {
    const nextDay = await request('/submitted', coordinator, { submittedDate: '2026-01-05', advisorId: advisor.id });
    assert.equal(nextDay.status, 200); assert.deepEqual(nextDay.body.plans.map(plan => plan._id), [String(late._id)]);
    assert.equal((await request('/submitted?status=Submitted&status=unknown', coordinator)).status, 400);
    assert.equal((await request('/submitted?advisorId=' + advisor.id + '&advisorId=invalid', coordinator)).status, 400);
    assert.equal((await request('/submitted', coordinator, { submittedDate: '2026-02-30' })).status, 400);
    assert.equal((await request('/submitted?status=Submitted&status=Accepted', advisor)).status, 403);
  } finally { await GraduationPlan.deleteOne({ _id: late._id }); }
});

test('legacy rejected plans remain visible without exposing current private draft contents', async () => {
  const student = await User.findOne({ studentId: '64-12345' });
  const legacy = await GraduationPlan.create({ student: student._id, advisor: advisor._id, status: 'Private Draft', coordinatorDecision: 'Rejected', submittedAt: new Date('2026-01-03'),
    termsPlan: [{ termSeason: 'Winter', academicYear: '2026/2027', totalCreditHours: 3, courses: [{ courseCode: 'PRIVATE-LEGACY-EDIT', creditHours: 3 }] }] });
  try {
    const result = await request('/submitted', coordinator, { status: 'Rejected' });
    const visible = result.body.plans.find(plan => plan._id === legacy.id);
    assert.equal(visible.status, 'Rejected'); assert.equal(visible.snapshotUnavailable, true);
    assert.deepEqual(visible.termsPlan, []); assert.ok(!JSON.stringify(visible).includes('PRIVATE-LEGACY-EDIT'));
  } finally { await GraduationPlan.deleteOne({ _id: legacy._id }); }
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

test('Coordinator decisions persist notes and audit data, return rejections privately, and permit advisor correction/resubmission', async () => {
  // Req 107 now revalidates resubmission using the same live academic context
  // as initial submission. Provide a valid current term instead of bypassing it.
  await AcademicTerm.create({ name: 'Current Winter', season: 'Winter', academicYear: '2026/2027', isCurrent: true,
    termStartDate: '2026-09-01', termEndDate: '2027-02-01', teachingStartDate: '2026-09-15', teachingEndDate: '2027-01-15',
    advisingDeadline: '2027-01-01', normalStudentSwapDeadline: '2027-01-01' });
  const student = await User.findOne({ role: 'Advising Student', studentId: '64-12345' });
  const acceptedPlan = await GraduationPlan.create({
    student,
    advisor,
    status: 'Submitted',
    submittedAt: new Date(),
  });
  const acceptance = await request(
    `/${acceptedPlan.id}/decision`,
    coordinator,
    {},
    'POST',
    { decision: 'Accepted', note: 'The student can complete the remaining requirements within one year.' },
  );
  assert.equal(acceptance.status, 200);
  assert.equal(acceptance.body.plan.status, 'Accepted');
  assert.equal(acceptance.body.plan.coordinatorDecision, 'Accepted');
  assert.equal(acceptance.body.plan.coordinatorNote, 'The student can complete the remaining requirements within one year.');
  assert.equal(acceptance.body.plan.reviewedBy._id, coordinator.id);
  assert.ok(acceptance.body.plan.reviewedAt);
  assert.equal(acceptance.body.plan.decisionHistory.length, 1);
  assert.equal(acceptance.body.plan.decisionHistory[0].decision, 'Accepted');
  assert.equal((await request(`/${acceptedPlan.id}/decision`, coordinator, {}, 'POST', {
    decision: 'Rejected',
    note: 'Cannot decide twice.',
  })).status, 409);

  const course = await Course.create({
    code: 'CSEN 999',
    name: 'Governance Resubmission Test',
    creditHours: 3,
    totalHours: 3,
    courseType: 'core',
    major: 'CS',
    faculty: 'MET',
    recommendedSemester: 10,
    offeringSeason: 'Both',
  });
  const resubmissionCourses = await request('/resubmission-courses', advisor);
  const spring = await AcademicTerm.create({ name: 'Next Spring', season: 'Spring', academicYear: '2026/2027',
    termStartDate: '2027-02-01', termEndDate: '2027-06-01', teachingStartDate: '2027-02-15', teachingEndDate: '2027-05-15',
    advisingDeadline: '2027-02-01', normalStudentSwapDeadline: '2027-02-01' });
  await CourseOffering.create({ course: course._id, term: spring._id, academicYear: spring.academicYear, season: spring.season, isPublished: true });
  assert.equal(resubmissionCourses.status, 200);
  assert.ok(resubmissionCourses.body.courses.some(item => item._id === String(course._id)));
  assert.equal((await request('/resubmission-courses', coordinator)).status, 403);
  const rejectedPlan = await GraduationPlan.create({
    student,
    advisor,
    status: 'Submitted',
    submittedAt: new Date(),
    termsPlan: [{
      termSeason: 'Winter',
      academicYear: '2026/2027',
      courses: [{
        course: course._id,
        courseCode: course.code,
        creditHours: course.creditHours,
      }],
      totalCreditHours: course.creditHours,
    }],
  });
  const rejection = await request(
    `/${rejectedPlan.id}/decision`,
    coordinator,
    {},
    'POST',
    { decision: 'Rejected', note: 'Move this course to the next planned term.' },
  );
  assert.equal(rejection.status, 200);
  assert.equal(rejection.body.plan.status, 'Private Draft');
  assert.equal(rejection.body.plan.coordinatorDecision, 'Rejected');
  assert.equal(rejection.body.plan.coordinatorNote, 'Move this course to the next planned term.');
  assert.equal(rejection.body.plan.reviewedBy._id, coordinator.id);
  assert.ok(rejection.body.plan.reviewedAt);
  assert.equal(rejection.body.plan.decisionHistory[0].decision, 'Rejected');

  const coordinatorPlans = await request('/submitted', coordinator);
  const rejectedSnapshot = coordinatorPlans.body.plans.find(plan => plan._id === rejectedPlan.id);
  assert.equal(rejectedSnapshot.status, 'Rejected');
  assert.equal(rejectedSnapshot.returnedForCorrection, true);
  assert.equal(rejectedSnapshot.termsPlan[0].termSeason, 'Winter');
  assert.ok(coordinatorPlans.body.plans.some(plan => plan._id === acceptedPlan.id && plan.status === 'Accepted'));
  await GraduationPlan.updateOne({ _id: rejectedPlan._id }, { $set: { 'termsPlan.0.courses.0.courseCode': 'PRIVATE-EDIT-ONLY' } });
  const rejectedOnly = await request('/submitted', coordinator, { status: 'Rejected', advisorId: advisor.id });
  const stillFrozen = rejectedOnly.body.plans.find(plan => plan._id === rejectedPlan.id);
  assert.equal(stillFrozen.status, 'Rejected');
  assert.notEqual(stillFrozen.termsPlan[0].courses[0].courseCode, 'PRIVATE-EDIT-ONLY');
  assert.ok(!JSON.stringify(stillFrozen).includes('PRIVATE-EDIT-ONLY'));
  assert.ok((await request('/submitted?status=Accepted&status=Rejected', coordinator)).body.plans.some(plan => plan._id === rejectedPlan.id));
  const advisorPlans = await request('/my-submitted', advisor);
  const visibleDraft = advisorPlans.body.plans.find(plan => plan._id === rejectedPlan.id);
  assert.ok(visibleDraft);
  assert.equal(visibleDraft.status, 'Private Draft');
  assert.equal(visibleDraft.coordinatorNote, 'Move this course to the next planned term.');
  assert.equal(visibleDraft.reviewedBy._id, coordinator.id);
  const otherAdvisorPlans = await request('/my-submitted', otherAdvisor);
  assert.ok(otherAdvisorPlans.body.plans.every(plan => plan._id !== rejectedPlan.id));

  const unauthorizedDecision = await request(
    `/${acceptedPlan.id}/decision`,
    advisor,
    {},
    'POST',
    { decision: 'Rejected', note: 'Not allowed.' },
  );
  assert.equal(unauthorizedDecision.status, 403);
  const validCorrection = [{
    termSeason: 'Winter',
    academicYear: '2026/2027',
    courses: [{ course: String(course._id) }],
    totalCreditHours: course.creditHours,
  }];
  assert.equal((await request(`/${acceptedPlan.id}/resubmit`, advisor, {}, 'POST', { termsPlan: validCorrection })).status, 409);
  assert.equal((await request(`/${acceptedPlan.id}/resubmit`, otherAdvisor, {}, 'POST', { termsPlan: validCorrection })).status, 404);

  const resubmission = await request(
    `/${rejectedPlan.id}/resubmit`,
    advisor,
    {},
    'POST',
    {
      termsPlan: [{
        termSeason: 'Spring',
        academicYear: '2026/2027',
        courses: [{ course: String(course._id), isExitExam: false }],
        totalCreditHours: 0,
      }],
    },
  );
  assert.equal(resubmission.status, 200);
  assert.equal(resubmission.body.plan.status, 'Submitted');
  assert.equal(resubmission.body.plan.termsPlan[0].termSeason, 'Spring');
  assert.equal(resubmission.body.plan.termsPlan[0].courses[0].courseCode, course.code);
  assert.equal(resubmission.body.plan.termsPlan[0].courses[0].creditHours, course.creditHours);
  assert.equal(resubmission.body.plan.termsPlan[0].totalCreditHours, course.creditHours);
  assert.equal(resubmission.body.plan.coordinatorNote, '');
  assert.equal(resubmission.body.plan.decisionHistory[0].note, 'Move this course to the next planned term.');
  assert.equal(resubmission.body.plan.decisionHistory.length, 1);
  assert.ok(resubmission.body.plan.submittedAt);

  const resubmittedToCoordinator = await request('/submitted', coordinator);
  assert.ok(resubmittedToCoordinator.body.plans.some(plan => plan._id === rejectedPlan.id));
});

test('Coordinator decision validation rejects missing notes, invalid decisions, malformed IDs and non-submitted plans', async () => {
  const student = await User.findOne({ role: 'Advising Student', studentId: '64-12345' });
  const draft = await GraduationPlan.create({ student, advisor, status: 'Private Draft' });
  for (const [planId, body, expectedStatus] of [
    [draft.id, { decision: 'Accepted', note: 'Valid note' }, 409],
    [draft.id, { decision: 'Invalid', note: 'Valid note' }, 400],
    [draft.id, { decision: 'Accepted', note: '  ' }, 400],
    ['not-an-object-id', { decision: 'Accepted', note: 'Valid note' }, 400],
  ]) {
    const result = await request(`/${planId}/decision`, coordinator, {}, 'POST', body);
    assert.equal(result.status, expectedStatus);
  }
});
