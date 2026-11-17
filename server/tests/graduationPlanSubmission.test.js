import { test, before, beforeEach, after, afterEach, mock } from 'node:test';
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
import Notification from '../models/Notification.js';
import { createGraduationDraft, getGraduationPlanContext, submitGraduationPlan, updateGraduationDraft, deleteGraduationDraft, getMyAcceptedGraduationPlans } from '../services/graduationPlanService.js';
import { getRequestContext, createExitExamRequest, decideExitExamRequest, listExitExamRequests, listMyExitExamRequests } from '../services/exitExamService.js';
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
  await Notification.init();
  process.env.JWT_SECRET = 'isolated-graduation-workflow-test';
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
});
beforeEach(async () => {
  await Notification.deleteMany({});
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
afterEach(() => mock.restoreAll());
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
  const notice = await Notification.findOne({ recipientId: coordinator._id, category: 'Exit Exam' });
  assert.equal(notice.actionLink, '/coordinator/exit-exams');
  assert.match(notice.eventKey, new RegExp(id(request)));
});
test('108 concurrent requests across advisors cannot create duplicates', async () => {
  const results = await Promise.allSettled([createExitExamRequest(advisor, requestBody()), createExitExamRequest(other, requestBody())]);
  assert.equal(results.filter(item => item.status === 'fulfilled').length, 1);
  assert.equal(await ExitExamRequest.countDocuments(), 1);
  assert.equal(await Notification.countDocuments({ category: 'Exit Exam' }), 1);
});

test('108 repeats after either decision without changing previous requests or notifications', async () => {
  const history = [];
  for (const decision of ['Approved', 'Rejected', 'Approved', 'Rejected']) {
    const created = await http(advisor, '/exit-exams', 'POST', requestBody());
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const pending = await ExitExamRequest.findById(created.data.request._id);
    assert.equal(pending.status, 'Pending');
    const duplicate = await http(other, '/exit-exams', 'POST', requestBody());
    assert.equal(duplicate.status, 409);
    const note = `Review attempt ${history.length + 1}: ${decision}`;
    const reviewed = await decideExitExamRequest(coordinator, id(pending), { ...decisionBody(pending, decision), note });
    history.push({ id: id(reviewed.request), decision, note, reviewedAt: reviewed.request.reviewedAt.toISOString() });
    for (const entry of history) {
      const stored = await ExitExamRequest.findById(entry.id);
      assert.equal(stored.status, entry.decision);
      assert.equal(stored.coordinatorResponseNote, entry.note);
      assert.equal(stored.reviewedAt.toISOString(), entry.reviewedAt);
    }
  }
  assert.equal(new Set(history.map(entry => entry.id)).size, 4);
  assert.equal(await ExitExamRequest.countDocuments(), 4);
  assert.equal(await Notification.countDocuments({ recipientId: coordinator._id, category: 'Exit Exam' }), 4);
  assert.equal(await Notification.countDocuments({ recipientId: student._id, category: 'Exit Exam' }), 4);
  assert.equal((await listMyExitExamRequests(student)).total, 4);
});

test('108 concurrent repeat requests after approval still create only one pending request', async () => {
  await approvedRequest();
  const results = await Promise.allSettled([createExitExamRequest(advisor, requestBody()), createExitExamRequest(other, requestBody())]);
  assert.equal(results.filter(item => item.status === 'fulfilled').length, 1);
  assert.equal(await ExitExamRequest.countDocuments({ status: 'Approved' }), 1);
  assert.equal(await ExitExamRequest.countDocuments({ status: 'Pending' }), 1);
  assert.equal(await Notification.countDocuments({ recipientId: coordinator._id, category: 'Exit Exam' }), 2);
});

test('108 repeated requests still require current failed-course eligibility', async () => {
  const approved = (await approvedRequest()).request;
  await User.updateOne({ _id: student._id }, { $set: { failedCourses: [] } });
  await assert.rejects(createExitExamRequest(advisor, requestBody()), { status: 409 });
  assert.equal(await ExitExamRequest.countDocuments(), 1);
  assert.equal((await ExitExamRequest.findById(approved._id)).status, 'Approved');
});

test('107 a later pending or rejected attempt preserves the earlier exit-exam approval', async () => {
  const original = (await approvedRequest()).request;
  const repeated = (await createExitExamRequest(advisor, requestBody())).request;
  assert.equal((await getGraduationPlanContext(advisor, id(student))).remainingCourses[0].exitExamApproved, true);
  await decideExitExamRequest(coordinator, id(repeated), decisionBody(repeated, 'Rejected'));
  assert.equal((await ExitExamRequest.findById(original._id)).status, 'Approved');
  const { plan } = await emptyDraft();
  const submitted = await submitGraduationPlan(advisor, id(plan), { updatedAt: plan.updatedAt.toISOString() });
  assert.equal(submitted.plan.termsPlan.flatMap(term => term.courses)[0].isExitExam, true);
  const accepted = await decideGraduationPlan({ coordinator, planId: id(plan), decision: 'Accepted', note: 'Earlier approval remains valid.' });
  assert.equal(accepted.status, 'Accepted');
});
test('109 approval persists note, coordinator identity and decision date', async () => {
  const { request } = await approvedRequest();
  assert.equal(request.status, 'Approved'); assert.equal(id(request.reviewedBy), id(coordinator));
  assert.ok(request.reviewedAt); assert.ok(request.coordinatorResponseNote);
  assert.equal(await Notification.countDocuments({ recipientId: student._id, category: 'Exit Exam' }), 1);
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
  const notice = await Notification.findOne({ recipientId: coordinator._id, category: 'Graduation Plan' });
  assert.equal(notice.actionLink, '/coordinator/graduation-plans');
  assert.match(notice.eventKey, new RegExp(id(plan)));
});

test('approved exit exam completes an empty semester allocation and permits Coordinator acceptance', async () => {
  await approvedRequest();
  const saved = await createGraduationDraft(advisor, { studentId: id(student), termsPlan: [], requireComplete: true });
  assert.equal(saved.complete, true); assert.deepEqual(saved.unassignedCourses, []);
  assert.deepEqual(saved.plan.termsPlan.flatMap(term => term.courses).map(item => [String(item.course), item.isExitExam]), [[id(course), true]]);
  assert.equal(saved.plan.termsPlan.flatMap(term => term.courses).filter(item => !item.isExitExam).length, 0);
  const submitted = await submitGraduationPlan(advisor, id(saved.plan), { updatedAt: saved.plan.updatedAt.toISOString(), termsPlan: [] });
  assert.equal(submitted.plan.status, 'Submitted');
  const accepted = await decideGraduationPlan({ coordinator, planId: id(saved.plan), decision: 'Accepted', note: 'Approved exit exam covers the only remaining failed course.' });
  assert.equal(accepted.status, 'Accepted');
});

test('a previously taught placement becomes an exit exam when its approval is available', async () => {
  const { plan } = await emptyDraft(); await approvedRequest();
  const context = await getGraduationPlanContext(advisor, id(student));
  const result = await updateGraduationDraft(advisor, id(plan), { updatedAt: plan.updatedAt.toISOString(), requireComplete: true,
    termsPlan: [{ ...context.terms[0], courses: [{ course: id(course), isExitExam: false }] }] });
  assert.equal(result.complete, true); assert.equal(result.plan.termsPlan[0].courses[0].isExitExam, true);
});

test('120 notification failure rolls back an exit-exam submission', async () => {
  mock.method(Notification, 'updateOne', async () => { throw new Error('Injected notification failure'); });
  await assert.rejects(createExitExamRequest(advisor, requestBody()), /Injected notification failure/);
  assert.equal(await ExitExamRequest.countDocuments(), 0);
});
test('120 notification failure leaves a graduation plan as a private draft', async () => {
  await approvedRequest(); const { plan } = await emptyDraft();
  mock.method(Notification, 'updateOne', async () => { throw new Error('Injected notification failure'); });
  await assert.rejects(submitGraduationPlan(advisor, id(plan), { updatedAt: plan.updatedAt.toISOString() }), /Injected notification failure/);
  assert.equal((await GraduationPlan.findById(plan._id)).status, 'Private Draft');
  assert.equal(await Notification.countDocuments({ category: 'Graduation Plan' }), 0);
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
  assert.equal(await Notification.countDocuments({ category: 'Graduation Plan' }), 1);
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
  assert.equal(await Notification.countDocuments({ category: 'Graduation Plan', recipientId: coordinator._id }), 2);
  const notice = await Notification.findOne({ recipientId: student._id, category: 'Graduation Plan' });
  assert.match(notice.message, /rejected/);
});

test('same student can submit a new plan after acceptance and receive an independent rejection', async () => {
  await approvedRequest();
  const submitNew = async () => {
    const { plan } = await emptyDraft();
    return (await submitGraduationPlan(advisor, id(plan), { updatedAt: plan.updatedAt.toISOString() })).plan;
  };
  const first = await submitNew();
  await decideGraduationPlan({ coordinator, planId: id(first), decision: 'Accepted', note: 'First valid plan accepted.' });
  const second = await submitNew();
  assert.notEqual(id(first), id(second));
  const rejection = await decideGraduationPlan({ coordinator, planId: id(second), decision: 'Rejected', note: 'Revise the new attempt.' });
  const resubmitted = await submitGraduationPlan(advisor, id(second), { updatedAt: rejection.updatedAt.toISOString() });
  await decideGraduationPlan({ coordinator, planId: id(resubmitted.plan), decision: 'Accepted', note: 'Corrected attempt accepted.' });
  const original = await GraduationPlan.findById(first._id);
  assert.equal(original.status, 'Accepted');
  assert.equal(original.decisionHistory.length, 1);
  assert.equal(original.coordinatorNote, 'First valid plan accepted.');
  assert.deepEqual((await GraduationPlan.findById(second._id)).decisionHistory.map(entry => entry.decision), ['Rejected', 'Accepted']);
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

test('114 returns only own Accepted plans; query identities and statuses cannot expose drafts', async () => {
  const records = await GraduationPlan.create(['Private Draft', 'Submitted', 'Rejected', 'Accepted'].map(status => ({
    student: student._id, advisor: advisor._id, status, coordinatorNote: status,
  })));
  await GraduationPlan.create({ student: other._id, advisor: advisor._id, status: 'Accepted' });
  const result = await getMyAcceptedGraduationPlans(student, { studentId: id(other), status: 'Private Draft' });
  assert.equal(result.total, 1); assert.equal(result.plans[0].id, id(records[3]));
  assert.equal(result.plans[0].status, 'Accepted'); assert.equal(result.plans[0].decisionHistory, undefined);
});
test('114 hides rejected plans returned to Private Draft', async () => {
  const { plan } = await emptyDraft();
  await GraduationPlan.updateOne({ _id: plan._id }, { $set: { status: 'Submitted' } });
  await decideGraduationPlan({ coordinator, planId: id(plan), decision: 'Rejected', note: 'Correct privately.' });
  assert.equal((await getMyAcceptedGraduationPlans(student)).total, 0);
});
test('108-109-107-113-114-115 workflow shares approvals and accepted plan data', async () => {
  await approvedRequest(); const { plan } = await emptyDraft();
  await submitGraduationPlan(advisor, id(plan), { updatedAt: plan.updatedAt.toISOString() });
  assert.equal((await getMyAcceptedGraduationPlans(student)).total, 0);
  await decideGraduationPlan({ coordinator, planId: id(plan), decision: 'Accepted', note: 'Graduation within one year confirmed.' });
  const accepted = (await getMyAcceptedGraduationPlans(student)).plans[0];
  assert.equal(accepted.advisorName, advisor.fullName); assert.equal(accepted.coordinatorName, coordinator.fullName);
  assert.equal(accepted.coordinatorNote, 'Graduation within one year confirmed.');
  assert.ok(accepted.acceptedAt); assert.equal(accepted.termsPlan[0].courses[0].isExitExam, true);
  assert.equal(accepted.termsPlan[0].courses[0].creditHours, 4);
  assert.equal((await listMyExitExamRequests(student)).items[0].status, 'Approved');
});
test('114 retains frozen course codes and credits if referenced course is removed', async () => {
  await GraduationPlan.create({ student: student._id, advisor: advisor._id, status: 'Accepted',
    termsPlan: [{ termSeason: 'Spring', academicYear: '2026/2027', totalCreditHours: 4,
      courses: [{ course: course._id, courseCode: 'SAVED101', creditHours: 4, isExitExam: true }] }] });
  await Course.deleteOne({ _id: course._id });
  const item = (await getMyAcceptedGraduationPlans(student)).plans[0].termsPlan[0].courses[0];
  assert.equal(item.courseCode, 'SAVED101'); assert.equal(item.creditHours, 4); assert.equal(item.courseName, null);
});
test('115 exposes own Pending, Approved and Rejected requests and coordinator responses', async () => {
  await ExitExamRequest.create(['Pending', 'Approved', 'Rejected'].map(status => ({ student: student._id, advisor: advisor._id,
    course: course._id, status, reasonWhyCannotBeRepeated: reason, coordinatorResponseNote: status === 'Pending' ? '' : `${status} note`,
    reviewedBy: status === 'Pending' ? null : coordinator._id, reviewedAt: status === 'Pending' ? null : new Date() })));
  await ExitExamRequest.create({ student: other._id, advisor: advisor._id, course: course._id, reasonWhyCannotBeRepeated: 'Private to another student' });
  const result = await listMyExitExamRequests(student, { studentId: id(other), status: 'Pending' });
  assert.equal(result.total, 3);
  assert.deepEqual(new Set(result.items.map(item => item.status)), new Set(['Pending', 'Approved', 'Rejected']));
  assert.equal(result.items.find(item => item.status === 'Approved').coordinatorResponseNote, 'Approved note');
  assert.equal(result.items.find(item => item.status === 'Rejected').reviewedBy.fullName, coordinator.fullName);
});
test('114/115 remain readable without a current term, schedule, or visible draft', async () => {
  await GraduationPlan.create({ student: student._id, advisor: advisor._id, status: 'Accepted' });
  await ExitExamRequest.create({ student: student._id, advisor: advisor._id, course: course._id, reasonWhyCannotBeRepeated: reason });
  await AcademicTerm.deleteMany({});
  assert.equal((await getMyAcceptedGraduationPlans(student)).total, 1);
  assert.equal((await listMyExitExamRequests(student)).total, 1);
});
test('114/115 pagination is bounded and validated; empty histories are successful', async () => {
  assert.equal((await getMyAcceptedGraduationPlans(student)).total, 0);
  assert.equal((await listMyExitExamRequests(student)).total, 0);
  for (const page of ['0', '-1', '1.5', ['1'], '9007199254740991']) {
    await assert.rejects(getMyAcceptedGraduationPlans(student, { page }), { status: 400 });
    await assert.rejects(listMyExitExamRequests(student, { page }), { status: 400 });
  }
  await GraduationPlan.insertMany(Array.from({ length: 21 }, () => ({ student: student._id, advisor: advisor._id, status: 'Accepted' })));
  const first = await getMyAcceptedGraduationPlans(student);
  const second = await getMyAcceptedGraduationPlans(student, { page: '2' });
  assert.equal(first.plans.length, 20); assert.equal(second.plans.length, 1);
  assert.ok(!first.plans.some(plan => plan.id === second.plans[0].id));
});
test('114/115 HTTP endpoints enforce student role and no-store responses', async () => {
  const normal = await User.create({ fullName: 'Normal', role: 'Normal Student', email: 'normal@student.guc.edu.eg', password: 'test-only' });
  for (const path of ['/graduation-plans/me/accepted', '/exit-exams/mine']) {
    assert.equal((await http(null, path)).status, 401);
    for (const actor of [advisor, coordinator, normal]) assert.equal((await http(actor, path)).status, 403);
    const result = await http(student, path); assert.equal(result.status, 200); assert.equal(result.cache, 'no-store');
  }
});
