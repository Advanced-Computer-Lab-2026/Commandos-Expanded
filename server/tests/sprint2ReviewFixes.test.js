import { before, beforeEach, after, afterEach, test, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import app from '../server.js';
import User from '../models/User.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import FinancialRecord from '../models/FinancialRecord.js';
import PaymentAttempt from '../models/PaymentAttempt.js';
import Notification from '../models/Notification.js';
import GraduationPlan from '../models/GraduationPlan.js';
import { createOpenDraft, addDraftCourses, addBachelorProjectToDraft, saveBachelorProjectSeason } from '../services/bachelorProjectService.js';
import { createRequest, decideRequest, getRequestDetails, withdrawRequest } from '../services/extraHoursWorkflowService.js';
import { chooseSettlement, payMyRequest, retryMyPayment, startPaymobCheckout } from '../services/extraHoursSettlementService.js';
import { getDraftValidation } from '../services/scheduleValidationService.js';
import { processSchedule } from '../services/scheduleLifecycleService.js';
import { createGraduationDraft, submitGraduationPlan } from '../services/graduationPlanService.js';
import { decideGraduationPlan } from '../services/gradPlanGovernanceService.js';
import { replicateTerm, previewTermReplication } from '../services/termReplicationService.js';
import { paymobProvider } from '../services/paymobProvider.js';
import { CORE_CURRICULUM, UNIVERSAL_OFFERING_CODES } from '../utils/offeringValidation.js';

let db, server, base, advisor, coordinator, student, term;
const id = value => String(value?._id ?? value);
const savedEnv = { ...process.env };
before(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(db.getUri()); await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); base = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map(collection => collection.deleteMany({})));
  process.env.JWT_SECRET = 'review-fixes-test-secret';
  advisor = await User.create({ fullName: 'Review Advisor', email: 'review.advisor@guc.edu.eg', role: 'Advisor', password: 'test-only', isAdvisingActive: true });
  coordinator = await User.create({ fullName: 'Review Coordinator', email: 'review.coord@guc.edu.eg', role: 'Coordinator', password: 'test-only' });
  student = await User.create({ fullName: 'Review Student', password: 'test-only', email: 'review.student@student.guc.edu.eg', role: 'Advising Student', studentType: 'Advising Student', studentId: '64-6666', major: 'CS', currentSemester: 9, gpa: 2, assignedAdvisor: advisor._id, walletBalance: 50000, creditHourAllowance: 24 });
  const now = Date.now(), day = 86400000;
  term = await AcademicTerm.create({ name: 'Review Winter', season: 'Winter', academicYear: '2026/2027', isCurrent: true, termStartDate: new Date(now-day), termEndDate: new Date(now+90*day), teachingStartDate: new Date(now), teachingEndDate: new Date(now+89*day), advisingDeadline: new Date(now+30*day), normalStudentSwapDeadline: new Date(now+30*day) });
  await createOpenDraft(advisor, id(student), {});
});
afterEach(() => mock.restoreAll());
after(async () => {
  await new Promise(resolve => server.close(resolve)); await mongoose.disconnect(); await db.stop();
  for (const key of ['JWT_SECRET','PAYMOB_SECRET_KEY','PAYMOB_PUBLIC_KEY','PAYMOB_HMAC_SECRET','PAYMOB_INTEGRATION_ID','APP_URL','CLIENT_URL']) {
    if (savedEnv[key] === undefined) delete process.env[key]; else process.env[key] = savedEnv[key];
  }
});
async function course(code, hours = 3, semester = 9, major = 'CS') {
  const row = await Course.create({ code, name: code, creditHours: hours, totalHours: hours, lectureHours: hours, courseType: 'core', faculty: 'MET', major, recommendedSemester: semester, offeringSeason: 'Winter' });
  await CourseOffering.create({ course: row._id, term: term._id, academicYear: term.academicYear, season: term.season, isPublished: true, eligibleMajorGroups: [{ major, semester }] });
  return row;
}
async function approved(courses) {
  const request = await createRequest(advisor, { studentId: id(student), termId: id(term), courses: courses.map(row => ({ courseId: id(row) })) });
  return decideRequest(coordinator, id(request), { decision: 'Approved', note: 'Reviewed eligibility' });
}
// Simulate approvals saved before the current validation rules.
async function legacyApproved(courses) {
  return ExtraHoursRequest.create({ student: student._id, advisor: advisor._id, term: term._id,
    requestedCourses: courses.map(row => ({ course: row._id, courseCode: row.code, courseName: row.name,
      creditHours: row.creditHours, pricePerHour: 800, subtotal: row.creditHours * 800 })),
    totalRequestedHours: courses.reduce((sum, row) => sum + row.creditHours, 0),
    totalCost: courses.reduce((sum, row) => sum + row.creditHours * 800, 0),
    coordinatorDecision: 'Approved', settlementStatus: 'Awaiting Payment Choice' });
}
async function http(actor, path) {
  const response = await fetch(base + '/api' + path, { headers: { Authorization: `Bearer ${jwt.sign({ id: id(actor) }, process.env.JWT_SECRET)}` } });
  return { status: response.status, body: await response.json() };
}
async function completeCurriculum() {
  const codes = [...new Set([...Object.keys(CORE_CURRICULUM), ...UNIVERSAL_OFFERING_CODES, 'CSEN102','EDPT201','ENGD301','DE101','DE202','DE303','DE404'])];
  await User.updateOne({ _id: student._id }, { $set: { completedCourses: codes.map(courseCode => ({ courseCode, grade: 'P', creditHours: 0 })) } });
}
async function addProject() {
  await completeCurriculum();
  await saveBachelorProjectSeason(advisor, id(student), { season: 'Winter', expectedVersion: 0 });
  const schedule = await Schedule.findOne({ student: student._id });
  await addBachelorProjectToDraft(advisor, id(student), { expectedVersion: schedule.version });
}

test('60 validates project companion counts at activation without restricting requirement 83 submission', async () => {
  await addProject(); const courses = await Promise.all(['RCORE901','RCORE902','RCORE903'].map(code => course(code)));
  const request = await approved(courses);
  await assert.rejects(chooseSettlement(student, id(request), { choice: 'Defer' }), /two core/);
  assert.equal((await ExtraHoursRequest.findById(request._id)).isHoursActivated, false);
});
for (const method of ['Defer','Wallet']) test(`60 ${method} cannot activate a stale approval with three core project companions`, async () => {
  const courses = await Promise.all(['RCORE901','RCORE902','RCORE903'].map(code => course(code)));
  const request = await legacyApproved(courses); await addProject();
  const before = await Schedule.findOne({ student: student._id }).lean();
  if (method === 'Wallet') await chooseSettlement(student, id(request), { choice: 'Pay Now' });
  await assert.rejects(method === 'Defer' ? chooseSettlement(student, id(request), { choice: 'Defer' }) : payMyRequest(student, id(request), { method: 'Wallet' }), /two core/);
  assert.deepEqual(await Schedule.findOne({ student: student._id }).lean(), before);
  assert.equal((await User.findById(student._id)).walletBalance, 50000);
  assert.equal(await FinancialRecord.countDocuments(), 0); assert.equal(await PaymentAttempt.countDocuments(), 0);
});
async function staleHourApproval() {
  const baseCourse = await course('RBASE901', 24);
  const request = await legacyApproved(await Promise.all(['REX901','REX902'].map(code => course(code))));
  const schedule = await Schedule.findOne({ student: student._id });
  await addDraftCourses(advisor, id(student), { phase: 'other', courseIds: [id(baseCourse)], expectedVersion: schedule.version });
  return request;
}
for (const method of ['Defer','Wallet','Paymob']) test(`83 ${method} rechecks the 27-hour limit after draft edits without charging or activating`, async () => {
  const request = await staleHourApproval();
  if (method !== 'Defer') await chooseSettlement(student, id(request), { choice: 'Pay Now' });
  Object.assign(process.env, { PAYMOB_SECRET_KEY: 'egy_sk_test_fixture', PAYMOB_PUBLIC_KEY: 'egy_pk_test_fixture', PAYMOB_HMAC_SECRET: 'test-hmac', PAYMOB_INTEGRATION_ID: '123', APP_URL: 'https://api.example.test', CLIENT_URL: 'http://localhost:5173' });
  const provider = mock.method(paymobProvider, 'createCheckout', async () => { throw new Error('Must not contact provider'); });
  const action = method === 'Defer' ? chooseSettlement(student, id(request), { choice: 'Defer' })
    : method === 'Wallet' ? payMyRequest(student, id(request), { method: 'Wallet' }) : startPaymobCheckout(student, id(request), { method: 'Paymob', phoneNumber: '01012345678' });
  await assert.rejects(action, error => error.status === 409 && /27-hour/.test(error.message));
  assert.equal(provider.mock.callCount(), 0); assert.equal(await FinancialRecord.countDocuments(), 0);
  assert.equal((await User.findById(student._id)).walletBalance, 50000); assert.equal((await ExtraHoursRequest.findById(request._id)).isHoursActivated, false);
});
test('79/81 final validation blocks legacy activated hours above the non-graduating ceiling', async () => {
  const request = await staleHourApproval();
  await ExtraHoursRequest.updateOne({ _id: request._id }, { $set: { isHoursActivated: true, settlementStatus: 'Paid' } });
  await Schedule.updateOne({ student: student._id }, { $push: { selectedCourses: { $each: request.requestedCourses.map(row => ({ course: row.course, courseCode: row.courseCode, courseName: row.courseName, creditHours: row.creditHours, extraHoursRequest: request._id })) } }, $set: { totalRegisteredHours: 30 } });
  const validation = await getDraftValidation(advisor, id(student)); assert.equal(validation.budget.allowedHours, 27);
  assert.ok(validation.issues.some(issue => issue.code === 'CREDIT_HOUR_LIMIT'));
  await assert.rejects(processSchedule(advisor, id(student), { expectedVersion: validation.version }), { status: 409 });
});
test('83 a proven graduating student may still activate more than three extra hours within 34', async () => {
  await completeCurriculum(); const baseCourse = await course('RBASE901', 24);
  const schedule = await Schedule.findOne({ student: student._id });
  await addDraftCourses(advisor, id(student), { phase: 'other', courseIds: [id(baseCourse)], expectedVersion: schedule.version });
  const request = await approved(await Promise.all(['REX901','REX902'].map(code => course(code))));
  assert.equal(request.eligibilitySnapshot.graduatingWithinYear, true);
  assert.equal((await chooseSettlement(student, id(request), { choice: 'Defer' })).isHoursActivated, true);
  assert.equal((await getDraftValidation(advisor, id(student))).budget.allowedHours, 30);
});
test('83/87 earlier-semester repeat is listed, priced and approved while future-semester course is rejected', async () => {
  const baseCourse = await course('RBASE901', 24);
  const schedule = await Schedule.findOne({ student: student._id });
  await addDraftCourses(advisor, id(student), { phase: 'other', courseIds: [id(baseCourse)], expectedVersion: schedule.version });
  const repeat = await course('CSEN301', 3, 3, 'Both');
  await User.updateOne({ _id: student._id }, { $set: { failedCourses: [repeat._id] } });
  const list = await http(advisor, `/extra-hours/available-courses?studentId=${id(student)}&termId=${id(term)}`);
  assert.equal(list.status, 200); assert.equal(list.body.find(row => row.courseCode === repeat.code).isRepeated, true);
  const request = await approved([repeat]); assert.equal(request.requestedCourses[0].pricePerHour, 1000);
  await assert.rejects(approved([await course('RFUTURE1001', 3, 10)]), { status: 400 });
});

async function submittedPlan() {
  const remaining = await course('RGRAD901');
  const future = await AcademicTerm.create({ name: 'Next Winter', season: 'Winter', academicYear: '2027/2028', termStartDate: '2027-09-01', termEndDate: '2028-02-01', teachingStartDate: '2027-09-15', teachingEndDate: '2028-01-15', advisingDeadline: '2028-01-01', normalStudentSwapDeadline: '2028-01-01' });
  const offering = await CourseOffering.create({ course: remaining._id, term: future._id, season: future.season, academicYear: future.academicYear, isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 9 }] });
  const { plan } = await createGraduationDraft(advisor, { studentId: id(student), termsPlan: [{ academicYear: future.academicYear, termSeason: future.season, courses: [{ course: id(remaining) }] }], requireComplete: true });
  const submitted = await submitGraduationPlan(advisor, id(plan), { updatedAt: plan.updatedAt.toISOString() });
  return { plan: submitted.plan, offering, remaining };
}
for (const change of ['offering','prerequisite','remaining course','credit hours']) test(`113 refuses acceptance after changed ${change}, preserves Submitted and permits rejection`, async () => {
  const { plan, offering, remaining } = await submittedPlan();
  if (change === 'offering') await CourseOffering.updateOne({ _id: offering._id }, { $set: { isPublished: false } });
  if (change === 'prerequisite') await Course.updateOne({ _id: remaining._id }, { $set: { prerequisiteCodes: ['UNMET101'] } });
  if (change === 'remaining course') await course('RNEW901');
  if (change === 'credit hours') await Course.updateOne({ _id: remaining._id }, { $set: { creditHours: 4 } });
  await Notification.deleteMany({});
  await assert.rejects(decideGraduationPlan({ coordinator, planId: id(plan), decision: 'Accepted', note: 'Checked' }), error => error.status === 409 && /no longer valid/.test(error.message));
  const saved = await GraduationPlan.findById(plan._id); assert.equal(saved.status, 'Submitted'); assert.equal(saved.decisionHistory.length, 0); assert.equal(await Notification.countDocuments(), 0);
  assert.equal((await decideGraduationPlan({ coordinator, planId: id(plan), decision: 'Rejected', note: 'Please correct the plan' })).status, 'Private Draft');
});
test('113 valid acceptance still commits once with decision history and student notice', async () => {
  const { plan } = await submittedPlan();
  assert.equal((await decideGraduationPlan({ coordinator, planId: id(plan), decision: 'Accepted', note: 'Confirmed' })).status, 'Accepted');
  assert.equal(await Notification.countDocuments({ recipientId: student._id, category: 'Graduation Plan' }), 1);
  await assert.rejects(decideGraduationPlan({ coordinator, planId: id(plan), decision: 'Accepted', note: 'Again' }), { status: 409 });
});
test('113 notification failure rolls back acceptance, history and planning locks', async () => {
  const { plan, offering } = await submittedPlan();
  const before = await CourseOffering.findById(offering._id).lean();
  mock.method(Notification, 'updateOne', async () => { throw new Error('Injected notification failure'); });
  await assert.rejects(decideGraduationPlan({ coordinator, planId: id(plan), decision: 'Accepted', note: 'Confirmed' }), /Injected/);
  assert.equal((await GraduationPlan.findById(plan._id)).status, 'Submitted');
  assert.deepEqual(await CourseOffering.findById(offering._id).lean(), before);
});
test('113 concurrent offering change causes retry and cannot accept stale academic data', async () => {
  const { plan, offering } = await submittedPlan();
  const update = CourseOffering.updateMany.bind(CourseOffering); let changed = false;
  mock.method(CourseOffering, 'updateMany', async (...args) => {
    if (!changed) { changed = true; await CourseOffering.updateOne({ _id: offering._id }, { $set: { isPublished: false } }); }
    return update(...args);
  });
  await assert.rejects(decideGraduationPlan({ coordinator, planId: id(plan), decision: 'Accepted', note: 'Confirmed' }), error => error.status === 409 && /no longer valid/.test(error.message));
  assert.equal((await GraduationPlan.findById(plan._id)).status, 'Submitted');
});
test('24 preview and execution reject later/equal source periods without copying records', async () => {
  const earlier = await AcademicTerm.create({ name: 'Earlier Winter', season: 'Winter', academicYear: '2025/2026', termStartDate: '2025-09-01', termEndDate: '2026-02-01', teachingStartDate: '2025-09-15', teachingEndDate: '2026-01-15', advisingDeadline: '2026-01-01', normalStudentSwapDeadline: '2026-01-01' });
  await course('RCOPY901'); const input = { sourceAcademicYear: term.academicYear, sourceSeason: term.season, targetTermId: id(earlier) };
  for (const run of [previewTermReplication, replicateTerm]) await assert.rejects(run(input), error => error.status === 400 && /earlier/.test(error.message));
  assert.equal(await CourseOffering.countDocuments({ term: earlier._id }), 0);
});
test('95 staff history retains failure and successful retry and rejects foreign Advisor/Student access', async () => {
  const baseCourse = await course('RBASE901', 24);
  const schedule = await Schedule.findOne({ student: student._id });
  await addDraftCourses(advisor, id(student), { phase: 'other', courseIds: [id(baseCourse)], expectedVersion: schedule.version });
  const request = await approved([await course('RHIST901')]); await chooseSettlement(student, id(request), { choice: 'Pay Now' });
  await payMyRequest(student, id(request), { method: 'Sandbox Gateway', scenario: 'declined' });
  await retryMyPayment(student, id(request), { method: 'Sandbox Gateway', scenario: 'approved' });
  for (const actor of [advisor, coordinator]) {
    const result = await http(actor, `/extra-hours/requests/${request._id}`); assert.equal(result.status, 200);
    assert.deepEqual(result.body.history.filter(event => event.type.startsWith('Payment attempt')).map(event => event.status), ['Failed','Completed']);
    assert.ok(result.body.history.some(event => event.type === 'Coordinator decision' && event.status === 'Approved'));
    assert.doesNotMatch(JSON.stringify(result.body.history), /gatewayOrderId|gatewayIntegrationId|providerTransactionId|cardNumber|securityCode/);
  }
  for (const role of ['Advisor','Advising Student']) {
    const other = await User.create({ fullName: role, email: role === 'Advisor' ? 'other@guc.edu.eg' : 'other@student.guc.edu.eg', role, password: 'test-only', isAdvisingActive: true });
    assert.equal((await http(other, `/extra-hours/requests/${request._id}`)).status, 404);
  }
});
test('95 history distinguishes an Advisor withdrawal from a Coordinator rejection', async () => {
  const baseCourse = await course('RBASE901', 24);
  const schedule = await Schedule.findOne({ student: student._id });
  await addDraftCourses(advisor, id(student), { phase: 'other', courseIds: [id(baseCourse)], expectedVersion: schedule.version });
  const request = await createRequest(advisor, { studentId: id(student), termId: id(term), courses: [{ courseId: id(await course('RWITH901')) }] });
  await withdrawRequest(advisor, id(request)); const details = await getRequestDetails(advisor, id(request));
  assert.ok(details.history.some(event => event.type === 'Advisor withdrawal'));
  assert.equal(details.history.some(event => event.type === 'Coordinator decision'), false);
});
