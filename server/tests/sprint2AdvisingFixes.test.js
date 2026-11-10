import { test, before, beforeEach, after, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import FinancialRecord from '../models/FinancialRecord.js';
import FinancialReversalRequest from '../models/FinancialReversalRequest.js';
import PaymentAttempt from '../models/PaymentAttempt.js';
import { paymobProvider } from '../services/paymobProvider.js';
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
import Notification from '../models/Notification.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import { CORE_CURRICULUM, UNIVERSAL_OFFERING_CODES } from '../utils/offeringValidation.js';
import { assessGraduationWithinYear } from '../services/extraHoursEligibilityService.js';
import { seedSlotChange } from './helpers/slotChangeApp.js';

let database, server, base, advisor, otherAdvisor, coordinator, student, term, course, offering, schedule;
const id = value => String(value?._id ?? value);
const savedSecret = process.env.JWT_SECRET;
const allCodes = [...new Set([...Object.entries(CORE_CURRICULUM).filter(([, row]) => ['CS', 'Both'].includes(row.major)).map(([code]) => code), ...UNIVERSAL_OFFERING_CODES, 'CSEN102'])];
const completions = (except = []) => allCodes.filter(code => !except.includes(code)).map(courseCode => ({ courseCode, grade: 'P', creditHours: 0, academicYear: '2025/2026', season: 'Winter' }));
const user = (name, role, fields = {}) => User.create({ fullName: name, email: `${name.toLowerCase()}@${role.includes('Student') ? 'student.' : ''}guc.edu.eg`, password: 'test-only', role, ...fields });
before(async () => {
  database = await MongoMemoryReplSet.create({ replSet: { count: 1 } }); await mongoose.connect(database.getUri());
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map(collection => collection.deleteMany({})));
  process.env.JWT_SECRET = 'advising-fixes-only';
  advisor = await user('Advisor', 'Advisor'); otherAdvisor = await user('OtherAdvisor', 'Advisor'); coordinator = await user('Coordinator', 'Coordinator');
  student = await user('Student', 'Advising Student', { studentType: 'Advising Student', studentId: '64-1234', assignedAdvisor: advisor._id, gpa: 2, major: 'CS', currentSemester: 5 });
  const day = 86400000, now = Date.now();
  term = await AcademicTerm.create({ name: 'Fixes term', academicYear: '2026/2027', season: 'Winter', isCurrent: true,
    termStartDate: new Date(now - day), termEndDate: new Date(now + 90 * day), teachingStartDate: new Date(now), teachingEndDate: new Date(now + 89 * day),
    advisingDeadline: new Date(now + 30 * day), normalStudentSwapDeadline: new Date(now + 30 * day) });
  course = await Course.create({ code: 'AUDIT701', name: 'Extra course', creditHours: 3, totalHours: 3, lectureHours: 3, courseType: 'core', offeringSeason: 'Both' });
  offering = await CourseOffering.create({ course: course._id, term: term._id, academicYear: term.academicYear, season: term.season, isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 5 }] });
  schedule = await Schedule.create({ student: student._id, term: term._id, scheduleType: 'Advising', status: 'Draft', allowedCreditHours: 30 });
});
afterEach(() => mock.restoreAll());
after(async () => {
  await new Promise(resolve => server.close(resolve)); await mongoose.disconnect(); await database.stop();
  if (savedSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = savedSecret;
});
async function http(actor, path, method = 'GET', body) {
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${jwt.sign({ id: id(actor) }, process.env.JWT_SECRET)}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
}
const submit = (rows = [{ courseId: id(course) }]) => http(advisor, '/api/extra-hours/requests', 'POST', { studentId: id(student), termId: id(term), courses: rows });
const decide = (request, decision = 'Approved', note = 'Reviewed current eligibility') => http(coordinator, `/api/extra-hours/requests/${id(request)}/decide`, 'PATCH', { decision, note });
const overview = () => http(advisor, `/api/advising-overview/student/${id(student)}/overview`);
const academicResult = (code, outcome = 'Failed') => ({ courseCode: code, grade: outcome === 'Passed' ? 'P' : 'F', outcome, creditHours: 3, academicYear: '2025/2026', season: 'Winter' });
async function setScheduledHours(hours) {
  await Schedule.updateOne({ _id: schedule._id }, { $set: { selectedCourses: [{ course: new mongoose.Types.ObjectId(), courseCode: 'BASE800', courseName: 'Existing courses', creditHours: hours }], totalRegisteredHours: hours } });
}
async function lateSemester() {
  await User.updateOne({ _id: student._id }, { $set: { currentSemester: 8 } });
  await CourseOffering.updateOne({ _id: offering._id }, { $set: { eligibleMajorGroups: [{ major: 'CS', semester: 8 }] } });
}

test('59 GPA probation is authoritative; RPW alone cannot establish bachelor eligibility', async () => {
  await User.updateOne({ _id: student._id }, { $set: { gpa: 3.7, academicStanding: 'Good Academic Standing', completedCourses: [{ courseCode: 'RPW401', grade: 'P' }], workflowStatus: 'Processed' } });
  const response = await overview(); assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.calculatedAllowance, 23); assert.equal(response.body.academicStanding, 'Probation');
  assert.equal(response.body.bachelorProjectEligible, false); assert.equal(response.body.workflowStatus, 'Draft');
  assert.ok(response.body.advisingReasons.includes('Probation'));
  const details = await http(coordinator, `/api/student-details/${id(student)}`);
  assert.equal(details.status, 200); assert.equal(details.body.student.creditHourAllowance, 23);
  assert.equal(details.body.student.academicStanding, 'Probation'); assert.equal(details.body.student.workflowStatus, 'Draft');
});
test('59 complete early curriculum and English permit bachelor project; missing English does not', async () => {
  await User.updateOne({ _id: student._id }, { $set: { completedCourses: completions() } });
  assert.equal((await overview()).body.bachelorProjectEligible, true);
  await User.updateOne({ _id: student._id }, { $set: { completedCourses: completions(['CPS402']) } });
  assert.equal((await overview()).body.bachelorProjectEligible, false);
});
test('59 only one or two failed early courses qualify for the bachelor exception', async () => {
  const failed = ['CSEN301', 'MATH301'];
  await User.updateOne({ _id: student._id }, { $set: { completedCourses: completions(failed), academicResults: failed.map(code => academicResult(code)) } });
  assert.equal((await overview()).body.bachelorProjectEligible, true);
  failed.push('ELCT301');
  await User.updateOne({ _id: student._id }, { $set: { completedCourses: completions(failed), academicResults: failed.map(code => academicResult(code)) } });
  assert.equal((await overview()).body.bachelorProjectEligible, false);
});
for (const [semester, expected] of [[3,26],[5,23],[7,21],[8,18]]) test(`59 semester ${semester} probation rounding is ${expected}`, async () => {
  await User.updateOne({ _id: student._id }, { $set: { currentSemester: semester, academicStanding: 'Probation' } });
  assert.equal((await overview()).body.calculatedAllowance, expected);
});
test('59 invalid or non-student overview does not leak account data', async () => {
  assert.equal((await http(advisor, '/api/advising-overview/student/invalid/overview')).status, 400);
  assert.equal((await http(advisor, `/api/advising-overview/student/${id(otherAdvisor)}/overview`)).status, 404);
});
for (const [gpa, standing] of [[3.7,'Good Academic Standing'],[4,'Good Academic Standing'],[2,'Probation']]) test(`83 blocks GPA ${gpa} and standing ${standing}`, async () => {
  await User.updateOne({ _id: student._id }, { $set: { gpa, academicStanding: standing } });
  assert.equal((await submit()).status, 400); assert.equal(await ExtraHoursRequest.countDocuments(), 0); assert.equal(await Notification.countDocuments(), 0);
});
test('83 below-threshold GPA can request correctly priced new hours', async () => {
  await User.updateOne({ _id: student._id }, { $set: { gpa: 3.69 } });
  const response = await submit(); assert.equal(response.status, 201, JSON.stringify(response.body));
  assert.equal(response.body.totalCost, 2400); assert.equal(response.body.eligibilitySnapshot.probation, false);
});
test('83 repeat pricing is determined from academic attempts, not the client toggle', async () => {
  await User.updateOne({ _id: student._id }, { $set: { academicResults: [{ ...academicResult(course.code), course: course._id }] } });
  const response = await submit([{ courseId: id(course), isRepeated: false }]);
  assert.equal(response.status, 201); assert.equal(response.body.totalCost, 3000); assert.equal(response.body.requestedCourses[0].isRepeated, true);
  const available = await http(advisor, `/api/extra-hours/available-courses?studentId=${id(student)}&termId=${id(term)}`);
  assert.equal(available.body[0].isRepeated, true);
});
test('83 fake repeat flag and completed courses cannot be submitted', async () => {
  assert.equal((await submit([{ courseId: id(course), isRepeated: true }])).status, 400);
  await User.updateOne({ _id: student._id }, { $set: { completedCourses: [{ course: course._id, courseCode: course.code, grade: 'P' }] } });
  assert.equal((await submit()).status, 400);
});
test('83 high semester alone does not grant the graduating-student exception', async () => {
  await lateSemester(); await setScheduledHours(25);
  const response = await submit(); assert.equal(response.status, 400);
  assert.equal(response.body.details.eligibility.graduatingWithinYear, false); assert.equal(response.body.details.eligibility.maxAllowed, 27);
});
test('83 non-graduating allowance plus three is inclusive and 34 remains a hard cap', async () => {
  await lateSemester(); await setScheduledHours(24); assert.equal((await submit()).status, 201);
  await ExtraHoursRequest.deleteMany({}); await setScheduledHours(25); assert.equal((await submit()).status, 400);
  await User.updateOne({ _id: student._id }, { $set: { currentSemester: 3 } });
  await CourseOffering.updateOne({ _id: offering._id }, { $set: { eligibleMajorGroups: [{ major: 'CS', semester: 3 }] } });
  await setScheduledHours(32); assert.equal((await submit()).status, 400);
});
test('83 real remaining-course feasibility permits the one-year exception', async () => {
  await lateSemester(); await User.updateOne({ _id: student._id }, { $set: { completedCourses: completions() } });
  const baseCourse = await Course.create({ code: 'BASE800', name: 'Base courses', creditHours: 24, totalHours: 24, courseType: 'core', offeringSeason: 'Winter' });
  await CourseOffering.create({ course: baseCourse._id, term: term._id, academicYear: term.academicYear, season: 'Winter', isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 8 }] });
  await Schedule.updateOne({ _id: schedule._id }, { $set: { selectedCourses: [{ course: baseCourse._id, courseCode: baseCourse.code, creditHours: 24 }], totalRegisteredHours: 24 } });
  await Course.updateOne({ _id: course._id }, { $set: { creditHours: 6 } });
  const response = await submit(); assert.equal(response.status, 201, JSON.stringify(response.body));
  assert.equal(response.body.eligibilitySnapshot.graduatingWithinYear, true); assert.equal(response.body.eligibilitySnapshot.projectedTotalHours, 30);
  assert.equal(response.body.eligibilitySnapshot.maxAllowed, 34);
});
test('83 graduation feasibility respects prerequisite order and actual published offerings', () => {
  const a = { _id: new mongoose.Types.ObjectId(), code: 'A701', faculty: 'MET', major: 'Both', creditHours: 3, offeringSeason: 'Both' };
  const b = { ...a, _id: new mongoose.Types.ObjectId(), code: 'B701', prerequisiteCodes: [a.code] };
  const next = { _id: new mongoose.Types.ObjectId(), season: 'Spring' };
  const offered = (course, term) => ({ course: course._id, term: term._id, isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 8 }] });
  const context = { student: { faculty: 'MET', major: 'CS', currentSemester: 8, completedCourses: completions() }, catalogue: [a,b], terms: [term.toObject(), next], fixedCourses: [{ course: a._id }], offerings: [offered(a,term), offered(b,term)] };
  assert.equal(assessGraduationWithinYear(context), false);
  context.offerings.push(offered(b,next)); assert.equal(assessGraduationWithinYear(context), true);
  context.offerings[2].isPublished = false; assert.equal(assessGraduationWithinYear(context), false);
});
test('83 concurrent requests cannot jointly exceed the allowed term hours', async () => {
  await lateSemester(); await setScheduledHours(24); await Course.updateOne({ _id: course._id }, { $set: { creditHours: 2 } });
  const another = await Course.create({ code: 'OTHER800', name: 'Other course', creditHours: 2, totalHours: 2, courseType: 'core', offeringSeason: 'Winter' });
  await CourseOffering.create({ course: another._id, term: term._id, academicYear: term.academicYear, season: 'Winter', isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 8 }] });
  const responses = await Promise.all([submit(), submit([{ courseId: id(another) }])]);
  assert.deepEqual(responses.map(row => row.status).sort(), [201,400]); assert.equal(await ExtraHoursRequest.countDocuments(), 1);
});
test('84 details expose current checks; another advisor cannot read them', async () => {
  const created = await submit(); const path = `/api/extra-hours/requests/${created.body._id}`;
  const details = await http(coordinator,path); assert.equal(details.status, 200); assert.equal(details.body._id, created.body._id);
  assert.equal(details.body.eligibility.eligible, true); assert.equal(details.body.eligibility.projectedTotalHours, 3);
  assert.ok(details.body.eligibility.checks.some(row => row.key === 'quotedCost' && row.passed));
  assert.equal((await http(otherAdvisor,path)).status, 404);
  await User.updateOne({ _id: student._id }, { $set: { gpa: 4 } });
  assert.equal((await http(coordinator,path)).body.eligibility.eligible, false);
});
test('86 all filters combine and preserve advisor scoping', async () => {
  const original = (await submit()).body;
  await ExtraHoursRequest.updateOne({ _id: original._id }, { $set: { coordinatorDecision: 'Approved', settlementOption: 'Wallet', settlementStatus: 'Failed' } });
  await ExtraHoursRequest.create({ student: student._id, advisor: otherAdvisor._id, term: term._id, requestedCourses: original.requestedCourses,
    totalRequestedHours: 3, totalCost: 2400, coordinatorDecision: 'Approved', settlementOption: 'Deferred Installment', settlementStatus: 'Refunded' });
  const path = `/api/extra-hours/requests?advisorId=${id(advisor)}&decision=Approved&settlementOption=Wallet&settlementStatus=Failed&studentId=64-1234`;
  const response = await http(coordinator,path); assert.equal(response.body.length, 1); assert.equal(response.body[0]._id, original._id);
  assert.equal((await http(coordinator,'/api/extra-hours/requests?settlementStatus=Refunded')).body.length,1);
  assert.equal((await http(advisor,`/api/extra-hours/requests?advisorId=${id(otherAdvisor)}`)).status,403);
  for (const query of ['settlementOption=unknown','settlementStatus=unknown','decision=unknown','advisorId=invalid','settlementOption[x]=Wallet']) assert.equal((await http(coordinator,`/api/extra-hours/requests?${query}`)).status,400);
  const options = await http(coordinator,'/api/extra-hours/requests/filter-options');
  assert.equal(options.status,200); assert.equal(options.body.advisors.length,2); assert.ok(options.body.settlementStatuses.includes('Refunded')); assert.ok(options.body.settlementStatuses.includes('Failed'));
});
for (const changed of ['GPA', 'inactive account', 'offering', 'hours', 'cost']) test(`87 revalidates changed ${changed} before approval`, async () => {
  const created = (await submit()).body; await Notification.deleteMany({});
  if (changed === 'GPA') await User.updateOne({ _id: student._id }, { $set: { gpa: 3.7 } });
  if (changed === 'inactive account') await User.updateOne({ _id: student._id }, { $set: { isActive: false } });
  if (changed === 'offering') await CourseOffering.updateOne({ _id: offering._id }, { $set: { isPublished: false } });
  if (changed === 'hours') await Course.updateOne({ _id: course._id }, { $set: { creditHours: 4 } });
  if (changed === 'cost') await ExtraHoursRequest.updateOne({ _id: created._id }, { $set: { totalCost: 1 } });
  const response = await decide(created); assert.equal(response.status,409, JSON.stringify(response.body));
  assert.equal((await ExtraHoursRequest.findById(created._id)).coordinatorDecision,'Pending'); assert.equal(await Notification.countDocuments(),0);
  assert.equal((await decide(created,'Rejected','Eligibility no longer met')).status,200);
});
test('87 requires a response note and approval does not activate courses or hours', async () => {
  const created = (await submit()).body;
  for (const note of [null,'','  ','x'.repeat(1001)]) assert.equal((await decide(created,'Approved',note)).status,400);
  const response = await decide(created); assert.equal(response.status,200); assert.equal(response.body.isHoursActivated,false);
  assert.equal(response.body.eligibilitySnapshot.eligible,true); assert.equal((await Schedule.findById(schedule._id)).selectedCourses.length,0);
  const historical = await http(coordinator,`/api/extra-hours/requests/${created._id}`); assert.equal(historical.body.eligibility.eligible,true);
});
test('87 notification failure rolls back the decision and eligibility snapshot', async () => {
  const created = (await submit()).body;
  mock.method(Notification,'updateOne',async () => { throw new Error('Injected notification failure'); });
  assert.equal((await decide(created)).status,500); assert.equal((await ExtraHoursRequest.findById(created._id)).coordinatorDecision,'Pending');
});
test('42 student withdrawal changes only the owned pending request and notifies the advisor once', async () => {
  const f = await seedSlotChange(), path = `/api/slot-change-adjudication/requests/${f.s1.request._id}/withdraw`;
  const beforeSchedule = await Schedule.findById(f.s1.schedule._id).lean();
  assert.equal((await http(f.s2.student,path,'POST')).status,404);
  await AcademicTerm.updateOne({ _id: f.term._id }, { $set: { advisingDeadline: new Date(Date.now()-1000) } });
  assert.equal((await http(f.s1.student,path,'POST')).status,200); assert.equal((await http(f.s1.student,path,'POST')).status,409);
  assert.equal((await SlotChangeRequest.findById(f.s1.request._id)).status,'Withdrawn');
  assert.deepEqual(await Schedule.findById(f.s1.schedule._id).lean(),beforeSchedule);
  assert.equal(await Notification.countDocuments({ recipientId:f.advisorA._id }),1);
});

async function approvedPayment() {
  const created = (await submit()).body;
  assert.equal((await decide(created)).status, 200);
  assert.equal((await http(student, `/api/financial/me/extra-hours/${created._id}/choice`, 'POST', { choice: 'Pay Now' })).status, 200);
  return created;
}
test('95 student history includes owned pending and rejected decisions without exposing others', async () => {
  const created = (await submit()).body;
  assert.equal((await decide(created, 'Rejected', 'Course unavailable')).status, 200);
  const response = await http(student, '/api/financial/me/extra-hours?includeDecisions=true');
  assert.equal(response.status, 200); assert.equal(response.body.requests.length, 1);
  assert.equal(response.body.requests[0].coordinatorDecision, 'Rejected');
  assert.equal(response.body.requests[0].coordinatorResponseNote, 'Course unavailable');
  assert.ok(response.body.requests[0].reviewedAt);
  const stranger = await user('Stranger', 'Advising Student');
  assert.equal((await http(stranger, '/api/financial/me/extra-hours?includeDecisions=true')).body.requests.length, 0);
  assert.equal((await http(student, `/api/extra-hours/requests/${created._id}`)).status, 200);
});
for (const decision of ['Approved', 'Rejected']) test(`120 reversal request ${decision} is scoped, notifies and is atomic`, async () => {
  const created = await approvedPayment();
  await User.updateOne({ _id: student._id }, { $set: { walletBalance: 5000 } });
  assert.equal((await http(student, `/api/financial/me/extra-hours/${created._id}/pay`, 'POST', { method: 'Wallet' })).status, 200);
  const record = await FinancialRecord.findOne({ request: created._id });
  await Notification.deleteMany({});
  const stranger = await user('Stranger', 'Advising Student');
  const path = `/api/financial/me/documents/${record._id}/reversal-request`;
  assert.equal((await http(stranger, path, 'POST', { reason: 'Wrong owner' })).status, 404);
  const result = await http(student, path, 'POST', { reason: 'Please cancel this course' });
  assert.equal(result.status, 201, JSON.stringify(result.body));
  assert.equal((await http(student, path, 'POST', { reason: 'Duplicate' })).status, 409);
  assert.equal(await Notification.countDocuments({ recipientId: coordinator._id, category: 'Financial Reversal' }), 1);
  const decisionPath = `/api/financial/reversal-requests/${result.body._id}/decision`;
  assert.equal((await http(advisor, decisionPath, 'POST', { decision, note: 'Reviewed' })).status, 403);
  const answer = await http(coordinator, decisionPath, 'POST', { decision, note: 'Reviewed' });
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  assert.equal((await FinancialReversalRequest.findById(result.body._id)).status, decision);
  assert.equal((await User.findById(student._id)).walletBalance, decision === 'Approved' ? 5000 : 2600);
  assert.equal((await http(coordinator, decisionPath, 'POST', { decision, note: 'Repeated' })).status, 409);
  assert.equal((await http(stranger, '/api/financial/reversal-requests')).body.length, 0);
  assert.equal(await Notification.countDocuments({ recipientId: student._id }), 1);
});
test('120 notification failure rolls back reversal submission', async () => {
  const created = await approvedPayment();
  await User.updateOne({ _id: student._id }, { $set: { walletBalance: 5000 } });
  await http(student, `/api/financial/me/extra-hours/${created._id}/pay`, 'POST', { method: 'Wallet' });
  const record = await FinancialRecord.findOne({ request: created._id });
  mock.method(Notification, 'updateOne', async () => { throw new Error('Injected notification failure'); });
  assert.equal((await http(student, `/api/financial/me/documents/${record._id}/reversal-request`, 'POST', { reason: 'Cancel' })).status, 500);
  assert.equal(await FinancialReversalRequest.countDocuments(), 0);
  assert.equal((await FinancialRecord.findById(record._id)).status, 'Completed');
});
const hmacFields = ['amount_cents','created_at','currency','error_occured','has_parent_transaction','id','integration_id','is_3d_secure','is_auth','is_capture','is_refunded','is_standalone_payment','is_voided','order.id','owner','pending','source_data.pan','source_data.sub_type','source_data.type','success'];
async function gatewayFixture() {
  let orderId = 455;
  Object.assign(process.env, { PAYMOB_SECRET_KEY: 'egy_sk_test_fixture', PAYMOB_PUBLIC_KEY: 'egy_pk_test_fixture', PAYMOB_HMAC_SECRET: 'test-hmac', PAYMOB_INTEGRATION_ID: '123', APP_URL: 'https://api.example.test', CLIENT_URL: 'http://localhost:5173' });
  mock.method(paymobProvider, 'createCheckout', async (config, payload) => {
    assert.equal(payload.amount, 240000); assert.equal(payload.notification_url, 'https://api.example.test/api/financial/paymob/callback');
    return { orderId: String(++orderId), checkoutUrl: 'https://accept.paymob.com/unifiedcheckout/?test=1' };
  });
  const created = await approvedPayment();
  const result = await http(student, `/api/financial/me/extra-hours/${created._id}/pay`, 'POST', { method: 'Paymob', phoneNumber: '01012345678' });
  assert.equal(result.status, 200, JSON.stringify(result.body)); assert.match(result.body.checkoutUrl, /^https:\/\/accept.paymob.com\//);
  const obj = { amount_cents: 240000, created_at: new Date().toISOString(), currency: 'EGP', error_occured: false, has_parent_transaction: false,
    id: 789, integration_id: 123, is_3d_secure: true, is_auth: false, is_capture: false, is_refunded: false, is_standalone_payment: true, is_voided: false,
    order: { id: 456 }, owner: 1, pending: false, source_data: { pan: '2346', sub_type: 'MasterCard', type: 'card' }, success: true };
  return { created, obj };
}
function callback(obj, signature) {
  const sig = signature ?? crypto.createHmac('sha512', 'test-hmac').update(hmacFields.map(path => path.split('.').reduce((v,k) => v[k], obj)).join('')).digest('hex');
  return http(null, `/api/financial/paymob/callback?hmac=${sig}`, 'POST', { obj });
}
test('91 Paymob callback verifies signature, amount, order and pending state before activating once', async () => {
  const { created, obj } = await gatewayFixture();
  assert.equal((await callback(obj, 'a'.repeat(128))).status, 401);
  assert.equal((await callback({ ...obj, amount_cents: 1 })).status, 409);
  assert.equal((await callback({ ...obj, order: { id: 999 } })).status, 404);
  assert.equal((await callback({ ...obj, pending: true })).body.status, 'Pending');
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.length, 0);
  assert.equal((await http(student, `/api/financial/me/extra-hours/${created._id}/pay`, 'POST', { method: 'Wallet' })).status, 409);
  assert.equal((await http(student, `/api/financial/me/extra-hours/${created._id}/choice`, 'POST', { choice: 'Defer' })).status, 409);
  for (let index = 0; index < 2; index++) assert.equal((await callback(obj)).body.status, 'Completed');
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.length, 1);
  assert.equal(await FinancialRecord.countDocuments({ request: created._id }), 1);
  assert.equal(await Notification.countDocuments({ recipientId: student._id, category: 'Payment Confirmation' }), 1);
  assert.equal(await PaymentAttempt.countDocuments({ provider: 'Paymob' }), 1);
});
test('91 failed provider checkout leaves retryable request without courses or receipt', async () => {
  const { created, obj } = await gatewayFixture();
  assert.equal((await callback({ ...obj, success: false })).body.status, 'Failed');
  assert.equal((await ExtraHoursRequest.findById(created._id)).settlementStatus, 'Failed');
  assert.equal(await FinancialRecord.countDocuments(), 0);
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.length, 0);
});
test('93 a cancelled Paymob payment can retry with a different provider order', async () => {
  const { created, obj } = await gatewayFixture();
  const cancelled = await callback({ ...obj, success: false, is_voided: true });
  assert.equal(cancelled.body.status, 'Failed');
  const retried = await http(student, `/api/financial/me/extra-hours/${created._id}/retry`, 'POST', { method: 'Paymob', phoneNumber: '01012345678' });
  assert.equal(retried.status, 200, JSON.stringify(retried.body));
  assert.equal(await FinancialRecord.countDocuments(), 0);
  assert.equal((await callback({ ...obj, order: { id: 457 }, id: 790 })).body.status, 'Completed');
  assert.equal(await FinancialRecord.countDocuments(), 1);
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.length, 1);
});
test('91 successful callback rolls back all writes if notification fails', async () => {
  const { created, obj } = await gatewayFixture();
  mock.method(Notification, 'updateOne', async () => { throw new Error('Injected notification failure'); });
  assert.equal((await callback(obj)).status, 500);
  assert.equal((await PaymentAttempt.findOne({ request: created._id })).status, 'Pending');
  assert.equal(await FinancialRecord.countDocuments(), 0);
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.length, 0);
});
test('91 parallel checkout starts create one pending attempt; provider failure is retryable', async () => {
  Object.assign(process.env, { PAYMOB_SECRET_KEY: 'egy_sk_test_fixture', PAYMOB_PUBLIC_KEY: 'egy_pk_test_fixture', PAYMOB_HMAC_SECRET: 'test-hmac', PAYMOB_INTEGRATION_ID: '123', APP_URL: 'https://api.example.test', CLIENT_URL: 'http://localhost:5173' });
  const created = await approvedPayment();
  mock.method(paymobProvider, 'createCheckout', async () => ({ orderId: '1234', checkoutUrl: 'https://accept.paymob.com/unifiedcheckout/?test=1' }));
  const path = `/api/financial/me/extra-hours/${created._id}/pay`;
  const results = await Promise.all([http(student, path, 'POST', { method: 'Paymob', phoneNumber: '01012345678' }), http(student, path, 'POST', { method: 'Paymob', phoneNumber: '01012345678' })]);
  assert.deepEqual(results.map(result => result.status).sort(), [200,409]);
  assert.equal(await PaymentAttempt.countDocuments(), 1);
  assert.equal((await http(student, path, 'POST', { method: 'Paymob', phoneNumber: '01012345678', cardNumber: 'forbidden' })).status, 400);
});
test('91 provider initialization failure does not activate or charge the request', async () => {
  const created = await approvedPayment();
  mock.method(paymobProvider, 'createCheckout', async () => { throw new Error('Provider failure'); });
  assert.equal((await http(student, `/api/financial/me/extra-hours/${created._id}/pay`, 'POST', { method: 'Paymob', phoneNumber: '01012345678' })).status, 500);
  assert.equal((await PaymentAttempt.findOne()).status, 'Failed');
  assert.equal((await ExtraHoursRequest.findById(created._id)).settlementStatus, 'Failed');
  assert.equal(await FinancialRecord.countDocuments(), 0);
});
test('83/91 processed schedules and newly probationary accounts cannot receive extra courses', async () => {
  const created = await approvedPayment();
  await User.updateOne({ _id: student._id }, { $set: { walletBalance: 5000 } });
  await Schedule.updateOne({ _id: schedule._id }, { $set: { status: 'Processed', processedAt: new Date() } });
  assert.equal((await http(student, `/api/financial/me/extra-hours/${created._id}/pay`, 'POST', { method: 'Wallet' })).status, 409);
  assert.equal((await submit()).status, 409);
  await Schedule.updateOne({ _id: schedule._id }, { $set: { status: 'Draft' } });
  await User.updateOne({ _id: student._id }, { $set: { gpa: 4 } });
  assert.equal((await http(student, `/api/financial/me/extra-hours/${created._id}/pay`, 'POST', { method: 'Wallet' })).status, 409);
  assert.equal((await User.findById(student._id)).walletBalance, 5000);
  assert.equal(await FinancialRecord.countDocuments(), 0);
});
