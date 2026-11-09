import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import app from '../server.js';
import User from '../models/User.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import AcademicTerm from '../models/AcademicTerm.js';
import GraduationPlan from '../models/GraduationPlan.js';
import ExitExamRequest from '../models/ExitExamRequest.js';
import { createGraduationDraft, getGraduationPlanContext, submitGraduationPlan, updateGraduationDraft, deleteGraduationDraft } from '../services/graduationPlanService.js';
import { getRequestContext, createExitExamRequest, decideExitExamRequest, listExitExamRequests } from '../services/exitExamService.js';
import { decideGraduationPlan, resubmitGraduationPlan, getSubmittedPlans } from '../services/gradPlanGovernanceService.js';

let database, server, advisor, other, coordinator, student, course;
const id = value => String(value._id ?? value);
const reason = 'No valid placement fits the allowed credit-hour limit before graduation.';
const requestBody = () => ({ studentId: id(student), courseId: id(course), reasonWhyCannotBeRepeated: reason });
const decisionBody = (request, decision = 'Approved') => ({ decision, note: 'Eligibility checked against current academic records.', updatedAt: request.updatedAt.toISOString() });
const emptyDraft = () => createGraduationDraft(advisor, { studentId: id(student), termsPlan: [] });

before(async () => {
  database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(database.getUri());
  process.env.JWT_SECRET = 'isolated-graduation-workflow-test';
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
});
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Course.deleteMany({}), CourseOffering.deleteMany({}), AcademicTerm.deleteMany({}), GraduationPlan.deleteMany({}), ExitExamRequest.deleteMany({})]);
  const user = (name, role) => User.create({ fullName: name, role, password: 'test-only',
    email: `${name.toLowerCase()}@${role === 'Advising Student' ? 'student.' : ''}guc.edu.eg` });
  [advisor, other, coordinator, student] = await Promise.all([user('Advisor', 'Advisor'), user('Other', 'Advisor'), user('Coordinator', 'Coordinator'), user('Student', 'Advising Student')]);
  course = await Course.create({ code: 'FAILED101', name: 'Remaining failed course', major: 'CS', faculty: 'MET',
    creditHours: 4, totalHours: 4, lectureHours: 4, courseType: 'core', offeringSeason: 'Winter' });
  await User.updateOne({ _id: student._id }, { $set: { major: 'CS', currentSemester: 8, creditHourAllowance: 2, gpa: 2, failedCourses: [course._id] } });
  await AcademicTerm.create({ name: 'Current Winter', academicYear: '2026/2027', season: 'Winter', isCurrent: true,
    termStartDate: '2026-09-01', termEndDate: '2027-02-01', teachingStartDate: '2026-09-15', teachingEndDate: '2027-01-15',
    advisingDeadline: '2027-01-01', normalStudentSwapDeadline: '2027-01-01' });
  const future = await AcademicTerm.create({ name: 'Next Winter', academicYear: '2027/2028', season: 'Winter',
    termStartDate: '2027-09-01', termEndDate: '2028-02-01', teachingStartDate: '2027-09-15', teachingEndDate: '2028-01-15',
    advisingDeadline: '2028-01-01', normalStudentSwapDeadline: '2028-01-01' });
  await CourseOffering.create({ course: course._id, term: future._id, academicYear: future.academicYear, season: future.season, isPublished: true });
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  if (database) await database.stop();
});
async function http(actor, path, method = 'GET', body) {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, { method,
    headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${jwt.sign({ sub: id(actor) }, process.env.JWT_SECRET)}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: response.status === 204 ? null : await response.json(), cache: response.headers.get('cache-control') };
}
async function approvedRequest() {
  const { request } = await createExitExamRequest(advisor, requestBody());
  return decideExitExamRequest(coordinator, id(request), decisionBody(request));
}

test('108 eligibility requires exactly one remaining failed course with no valid placement', async () => {
  assert.equal((await getRequestContext(advisor, id(student))).eligible, true);
  await Course.updateOne({ _id: course._id }, { $set: { creditHours: 2 } });
  assert.equal((await getRequestContext(advisor, id(student))).eligible, false);
  await assert.rejects(createExitExamRequest(advisor, requestBody()), { status: 409 });
});
test('108 rejects more than one remaining course', async () => {
  await Course.create({ code: 'OTHER', name: 'Another remaining course', major: 'CS', creditHours: 2, totalHours: 2, courseType: 'core', offeringSeason: 'All' });
  await assert.rejects(createExitExamRequest(advisor, requestBody()), { status: 409 });
});
test('108 missing published offerings prevent a regular repeat even within credit allowance', async () => {
  await Course.updateOne({ _id: course._id }, { $set: { creditHours: 2 } });
  await CourseOffering.updateMany({}, { $set: { isPublished: false } });
  assert.equal((await getRequestContext(advisor, id(student))).eligible, true);
  assert.equal((await createExitExamRequest(advisor, requestBody())).request.status, 'Pending');
});
test('108 rejects a remaining course that has not failed', async () => {
  await User.updateOne({ _id: student._id }, { $set: { failedCourses: [] } });
  await assert.rejects(createExitExamRequest(advisor, requestBody()), { status: 409 });
});
test('108 validates explanation, course identity, and protected fields', async () => {
  for (const patch of [{ reasonWhyCannotBeRepeated: ' ' }, { reasonWhyCannotBeRepeated: 'x'.repeat(2001) }, { status: 'Approved' }, { courseId: 'invalid' }]) {
    await assert.rejects(createExitExamRequest(advisor, { ...requestBody(), ...patch }), { status: 400 });
  }
  await assert.rejects(createExitExamRequest(advisor, { ...requestBody(), courseId: id(new mongoose.Types.ObjectId()) }), { status: 409 });
});
test('108 persists authenticated creator and Pending status', async () => {
  const { request } = await createExitExamRequest(advisor, requestBody());
  assert.equal(request.status, 'Pending'); assert.equal(id(request.advisor), id(advisor));
  assert.equal(request.reasonWhyCannotBeRepeated, reason);
});
test('108 concurrent requests across advisors cannot create duplicates', async () => {
  const results = await Promise.allSettled([createExitExamRequest(advisor, requestBody()), createExitExamRequest(other, requestBody())]);
  assert.equal(results.filter(item => item.status === 'fulfilled').length, 1);
  assert.equal(await ExitExamRequest.countDocuments(), 1);
});
test('109 approval persists note, coordinator identity and decision date', async () => {
  const { request } = await approvedRequest();
  assert.equal(request.status, 'Approved'); assert.equal(id(request.reviewedBy), id(coordinator));
  assert.ok(request.reviewedAt); assert.ok(request.coordinatorResponseNote);
  const context = await getGraduationPlanContext(advisor, id(student));
  assert.equal(context.remainingCourses[0].exitExamApproved, true);
});
test('109 requires coordinator role and a response note', async () => {
  const { request } = await createExitExamRequest(advisor, requestBody());
  await assert.rejects(decideExitExamRequest(advisor, id(request), decisionBody(request)), { status: 403 });
  await assert.rejects(decideExitExamRequest(coordinator, id(request), { ...decisionBody(request), note: '' }), { status: 400 });
});
test('109 rechecks eligibility at approval but can reject an obsolete request', async () => {
  const { request } = await createExitExamRequest(advisor, requestBody());
  await Course.updateOne({ _id: course._id }, { $set: { creditHours: 2 } });
  await assert.rejects(decideExitExamRequest(coordinator, id(request), decisionBody(request)), { status: 409 });
  assert.equal((await decideExitExamRequest(coordinator, id(request), decisionBody(request, 'Rejected'))).request.status, 'Rejected');
});
test('109 rejects stale revisions and repeated decisions', async () => {
  const { request } = await createExitExamRequest(advisor, requestBody());
  await assert.rejects(decideExitExamRequest(coordinator, id(request), { ...decisionBody(request), updatedAt: new Date(0).toISOString() }), { status: 409 });
  await decideExitExamRequest(coordinator, id(request), decisionBody(request));
  await assert.rejects(decideExitExamRequest(coordinator, id(request), decisionBody(request, 'Rejected')), { status: 409 });
});
test('109 competing decisions resolve exactly once', async () => {
  const { request } = await createExitExamRequest(advisor, requestBody());
  const results = await Promise.allSettled(['Approved', 'Rejected'].map(decision => decideExitExamRequest(coordinator, id(request), decisionBody(request, decision))));
  assert.equal(results.filter(item => item.status === 'fulfilled').length, 1);
});
test('107 approved-only unassigned course is represented as an exit exam on submission', async () => {
  await approvedRequest(); const { plan } = await emptyDraft();
  const result = await submitGraduationPlan(advisor, id(plan), { updatedAt: plan.updatedAt.toISOString() });
  assert.equal(result.plan.status, 'Submitted'); assert.ok(result.plan.submittedAt);
  assert.equal(result.plan.termsPlan[0].courses[0].isExitExam, true);
  assert.equal(result.plan.termsPlan[0].totalCreditHours, 4);
});
test('107 pending/rejected exam requests cannot satisfy incomplete plan', async () => {
  const { request } = await createExitExamRequest(advisor, requestBody()); const { plan } = await emptyDraft();
  await assert.rejects(submitGraduationPlan(advisor, id(plan), { updatedAt: plan.updatedAt.toISOString() }), { status: 400 });
  await decideExitExamRequest(coordinator, id(request), decisionBody(request, 'Rejected'));
  await assert.rejects(submitGraduationPlan(advisor, id(plan), { updatedAt: plan.updatedAt.toISOString() }), { status: 400 });
});
test('107 submits valid regular allocation and rejects subsequent edit/delete', async () => {
  await Course.updateOne({ _id: course._id }, { $set: { creditHours: 2 } });
  const { plan } = await createGraduationDraft(advisor, { studentId: id(student), requireComplete: true,
    termsPlan: [{ academicYear: '2027/2028', termSeason: 'Winter', courses: [{ course: id(course) }] }] });
  await submitGraduationPlan(advisor, id(plan), { updatedAt: plan.updatedAt.toISOString() });
  await assert.rejects(updateGraduationDraft(advisor, id(plan), { termsPlan: [], updatedAt: plan.updatedAt.toISOString() }), { status: 404 });
  await assert.rejects(deleteGraduationDraft(advisor, id(plan), { updatedAt: plan.updatedAt.toISOString() }), { status: 404 });
  assert.equal((await getSubmittedPlans(coordinator)).length, 1);
});
test('107 rechecks published offerings, prerequisites and credit allowance at submission', async () => {
  await Course.updateOne({ _id: course._id }, { $set: { creditHours: 2 } });
  const { plan } = await createGraduationDraft(advisor, { studentId: id(student), termsPlan: [
    { academicYear: '2027/2028', termSeason: 'Winter', courses: [{ course: id(course) }] },
  ] });
  const submit = () => submitGraduationPlan(advisor, id(plan), { updatedAt: plan.updatedAt.toISOString() });
  await CourseOffering.updateMany({}, { $set: { isPublished: false } });
  await assert.rejects(submit(), /published offering/);
  await CourseOffering.updateMany({}, { $set: { isPublished: true } });
  await Course.updateOne({ _id: course._id }, { $set: { prerequisiteCodes: ['UNFINISHED'] } });
  await assert.rejects(submit(), /prerequisites/);
  await Course.updateOne({ _id: course._id }, { $set: { prerequisiteCodes: [] } });
  await User.updateOne({ _id: student._id }, { $set: { creditHourAllowance: 1 } });
  await assert.rejects(submit(), /limit exceeded/);
  assert.equal((await GraduationPlan.findById(plan._id)).status, 'Private Draft');
});
test('107 does not trust an old saved exit-exam flag after approval is removed', async () => {
  await approvedRequest();
  const { plan } = await createGraduationDraft(advisor, { studentId: id(student), termsPlan: [
    { academicYear: '2026/2027', termSeason: 'Spring', courses: [{ course: id(course), isExitExam: true }] },
  ] });
  await ExitExamRequest.updateMany({}, { $set: { status: 'Rejected' } });
  await assert.rejects(submitGraduationPlan(advisor, id(plan), { updatedAt: plan.updatedAt.toISOString() }), /approved exit exam/);
});
test('107 ownership, revision, and repeat-submission guards', async () => {
  await approvedRequest(); const { plan } = await emptyDraft();
  await assert.rejects(submitGraduationPlan(other, id(plan), { updatedAt: plan.updatedAt.toISOString() }), { status: 404 });
  await assert.rejects(submitGraduationPlan(advisor, id(plan), { updatedAt: new Date(0).toISOString() }), { status: 409 });
  const results = await Promise.allSettled([1, 2].map(() => submitGraduationPlan(advisor, id(plan), { updatedAt: plan.updatedAt.toISOString() })));
  assert.equal(results.filter(item => item.status === 'fulfilled').length, 1);
});
test('107 legacy resubmit uses same validator and cannot bypass missing courses', async () => {
  const { plan } = await emptyDraft();
  await assert.rejects(resubmitGraduationPlan({ advisor, planId: id(plan), termsPlan: [] }), { status: 400 });
  await approvedRequest();
  const submitted = await resubmitGraduationPlan({ advisor, planId: id(plan), termsPlan: [] });
  assert.equal(submitted.status, 'Submitted'); assert.equal(submitted.termsPlan[0].courses[0].isExitExam, true);
});
test('113 rejection then 107 resubmission preserves decision history', async () => {
  await approvedRequest(); const { plan } = await emptyDraft();
  await submitGraduationPlan(advisor, id(plan), { updatedAt: plan.updatedAt.toISOString() });
  const rejected = await decideGraduationPlan({ coordinator, planId: id(plan), decision: 'Rejected', note: 'Please resubmit.' });
  const resubmitted = await submitGraduationPlan(advisor, id(plan), { updatedAt: rejected.updatedAt.toISOString() });
  assert.equal(resubmitted.plan.decisionHistory.length, 1); assert.equal(resubmitted.plan.coordinatorDecision, null);
});
test('request lists respect ownership and coordinator visibility', async () => {
  await createExitExamRequest(advisor, requestBody());
  assert.equal((await listExitExamRequests(advisor)).total, 1);
  assert.equal((await listExitExamRequests(other)).total, 0);
  assert.equal((await listExitExamRequests(coordinator)).total, 1);
  await assert.rejects(listExitExamRequests(student), { status: 403 });
});
test('mounted HTTP endpoints enforce roles, persist decisions and submit plans', async () => {
  assert.equal((await http(null, '/exit-exams')).status, 401);
  assert.equal((await http(student, '/exit-exams')).status, 403);
  assert.equal((await http(coordinator, '/exit-exams', 'POST', requestBody())).status, 403);
  const created = await http(advisor, '/exit-exams', 'POST', requestBody());
  assert.equal(created.status, 201); assert.equal(created.cache, 'no-store');
  const request = created.data.request;
  const approved = await http(coordinator, `/exit-exams/${request._id}/decision`, 'POST', {
    decision: 'Approved', note: 'Approved based on academic record.', updatedAt: request.updatedAt,
  });
  assert.equal(approved.status, 200);
  const { plan } = await emptyDraft();
  const submitted = await http(advisor, `/graduation-plans/drafts/${plan._id}/submit`, 'POST', { updatedAt: plan.updatedAt.toISOString() });
  assert.equal(submitted.status, 200); assert.equal(submitted.data.plan.status, 'Submitted');
});
