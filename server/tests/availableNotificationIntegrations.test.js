import { test, before, beforeEach, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import app from '../server.js';
import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import FinancialRecord from '../models/FinancialRecord.js';
import PaymentAttempt from '../models/PaymentAttempt.js';
import Notification from '../models/Notification.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import { seedSlotChange } from './helpers/slotChangeApp.js';
import { deriveWorkflow, listWorkflowDashboard } from '../services/workflowDashboardService.js';

let database, server, base, advisor, otherAdvisor, coordinator, student, otherStudent, term, course, schedule;
const id = value => String(value?._id ?? value);
const savedSecret = process.env.JWT_SECRET, savedHmac = process.env.PAYMOB_HMAC_SECRET;
const user = (name, role, fields = {}) => User.create({ fullName: name, email: `${name.toLowerCase()}@${role.includes('Student') ? 'student.' : ''}guc.edu.eg`, password: 'test-only', role, ...fields });
before(async () => {
  database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(database.getUri());
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map(collection => collection.deleteMany({})));
  process.env.JWT_SECRET = 'integration-test-only'; process.env.PAYMOB_HMAC_SECRET = 'test-hmac-only';
  advisor = await user('Advisor', 'Advisor', { isAdvisingActive: true });
  otherAdvisor = await user('OtherAdvisor', 'Advisor', { isAdvisingActive: true });
  coordinator = await user('Coordinator', 'Coordinator');
  student = await user('Student', 'Advising Student', { studentId: '64-1234', studentType: 'Advising Student', major: 'CS', currentSemester: 5, assignedAdvisor: advisor._id, walletBalance: 10000 });
  otherStudent = await user('OtherStudent', 'Advising Student', { studentType: 'Advising Student', assignedAdvisor: otherAdvisor._id });
  const day = 86400000, now = Date.now();
  term = await AcademicTerm.create({ name: 'Notification Integration', academicYear: '2026/2027', season: 'Winter', isCurrent: true,
    termStartDate: new Date(now - day), termEndDate: new Date(now + 90 * day), teachingStartDate: new Date(now), teachingEndDate: new Date(now + 89 * day), advisingDeadline: new Date(now + 30 * day), normalStudentSwapDeadline: new Date(now + 30 * day) });
  course = await Course.create({ code: 'CSEN 999', name: 'Integration Course', creditHours: 3, totalHours: 3, lectureHours: 3, courseType: 'core', offeringSeason: 'Winter' });
  await CourseOffering.create({ course: course._id, term: term._id, academicYear: term.academicYear, season: term.season, isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 5 }] });
  schedule = await Schedule.create({ student: student._id, term: term._id, scheduleType: 'Advising', status: 'Draft', allowedCreditHours: 30, totalRegisteredHours: 0, remainingCreditHours: 30 });
});
afterEach(() => mock.restoreAll());
after(async () => {
  await new Promise(resolve => server.close(resolve)); await mongoose.disconnect(); await database.stop();
  if (savedSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = savedSecret;
  if (savedHmac === undefined) delete process.env.PAYMOB_HMAC_SECRET; else process.env.PAYMOB_HMAC_SECRET = savedHmac;
});
async function http(actor, path, method = 'GET', body) {
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${jwt.sign({ id: id(actor) }, process.env.JWT_SECRET)}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: response.status, body: data };
}
const submit = (actor = advisor) => http(actor, '/api/extra-hours/requests', 'POST', { studentId: id(student), termId: id(term), courses: [{ courseId: id(course) }] });
const financial = (request, action) => `/api/financial/me/extra-hours/${id(request)}/${action}`;
async function approved() {
  return ExtraHoursRequest.create({ student: student._id, advisor: advisor._id, term: term._id,
    requestedCourses: [{ course: course._id, courseCode: course.code, courseName: course.name, creditHours: 3, pricePerHour: 800, subtotal: 2400 }],
    totalRequestedHours: 3, totalCost: 2400, coordinatorDecision: 'Approved', settlementStatus: 'Awaiting Payment Choice' });
}
function failNotification() { mock.method(Notification, 'updateOne', async () => { throw new Error('Injected notification failure'); }); }
async function assertUnsettled(request) {
  assert.equal((await User.findById(student._id)).walletBalance, 10000);
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.length, 0);
  assert.equal((await ExtraHoursRequest.findById(request._id)).isHoursActivated, false);
  assert.equal(await FinancialRecord.countDocuments(), 0); assert.equal(await Notification.countDocuments(), 0);
}
test('83 creates coordinator notice and dashboard action; duplicate and unauthorized submissions do not notify', async () => {
  const response = await submit(); assert.equal(response.status, 201, JSON.stringify(response.body));
  const notice = await Notification.findOne(); assert.equal(id(notice.recipientId), id(coordinator));
  assert.equal(notice.category, 'Extra Hours'); assert.equal(notice.actionLink, '/coordinator/extra-hours-requests');
  assert.match(notice.message, /Student \(64-1234\)/);
  const dashboard = await listWorkflowDashboard();
  assert.equal(dashboard.items.find(item => item.id === id(student)).requests[0].link, notice.actionLink);
  assert.equal((await submit()).status, 409); assert.equal((await submit(otherAdvisor)).status, 403);
  assert.equal((await submit(student)).status, 403); assert.equal(await Notification.countDocuments(), 1);
});
test('83 rolls back request creation if notification fails', async () => {
  failNotification(); assert.equal((await submit()).status, 500);
  assert.equal(await ExtraHoursRequest.countDocuments(), 0); assert.equal(await Notification.countDocuments(), 0);
});
test('83 transaction retry leaves exactly one request and coordinator notification', async () => {
  const original = Notification.updateOne; let attempts = 0;
  mock.method(Notification, 'updateOne', async function (...args) {
    const result = await original.apply(this, args);
    if (++attempts === 1) {
      const error = new mongoose.mongo.MongoServerError({ message: 'Injected transient failure' });
      error.addErrorLabel('TransientTransactionError'); throw error;
    }
    return result;
  });
  assert.equal((await submit()).status, 201); assert.equal(attempts, 2);
  assert.equal(await ExtraHoursRequest.countDocuments(), 1); assert.equal(await Notification.countDocuments(), 1);
});
test('87 concurrent decisions commit one outcome and one student notice', async () => {
  const created = await submit(); await Notification.deleteMany({});
  const path = `/api/extra-hours/requests/${created.body._id}/decide`;
  const results = await Promise.all(['Approved', 'Rejected'].map(decision => http(coordinator, path, 'PATCH', { decision })));
  assert.deepEqual(results.map(result => result.status).sort(), [200, 400]);
  assert.equal(await Notification.countDocuments(), 1);
  const request = await ExtraHoursRequest.findById(created.body._id);
  assert.match((await Notification.findOne()).message, new RegExp(request.coordinatorDecision.toLowerCase()));
});
for (const decision of ['Approved', 'Rejected']) test(`87 ${decision} notifies only the owning student once`, async () => {
  const created = await submit(); await Notification.deleteMany({});
  const path = `/api/extra-hours/requests/${created.body._id}/decide`;
  assert.equal((await http(coordinator, path, 'PATCH', { decision, note: 'Reviewed' })).status, 200);
  const notice = await Notification.findOne(); assert.equal(id(notice.recipientId), id(student));
  assert.match(notice.message, new RegExp(decision.toLowerCase())); assert.equal(notice.actionLink, '/student/extra-hours-payment');
  assert.equal((await http(coordinator, path, 'PATCH', { decision })).status, 400);
  assert.equal(await Notification.countDocuments(), 1);
});
test('87 notification failure rolls back decision', async () => {
  const created = await submit(); await Notification.deleteMany({}); failNotification();
  assert.equal((await http(coordinator, `/api/extra-hours/requests/${created.body._id}/decide`, 'PATCH', { decision: 'Approved' })).status, 500);
  assert.equal((await ExtraHoursRequest.findById(created.body._id)).coordinatorDecision, 'Pending');
});
test('87 decision racing advisor withdrawal cannot leave a stale decision notice', async () => {
  const created = await submit(); await Notification.deleteMany({});
  const path = `/api/extra-hours/requests/${created.body._id}`;
  const results = await Promise.all([http(coordinator, `${path}/decide`, 'PATCH', { decision: 'Approved' }), http(advisor, `${path}/withdraw`, 'PATCH')]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 400]);
  const request = await ExtraHoursRequest.findById(created.body._id);
  assert.equal(await Notification.countDocuments(), request.coordinatorDecision === 'Approved' ? 1 : 0);
});
test('90 choosing Pay Now has no success notice; 91 wallet payment creates one owned receipt notice', async () => {
  const request = await approved();
  assert.equal((await http(student, financial(request, 'choice'), 'POST', { choice: 'Pay Now' })).status, 200);
  assert.equal(await Notification.countDocuments(), 0);
  const response = await http(student, financial(request, 'pay'), 'POST', { method: 'Wallet' }); assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal((await User.findById(student._id)).walletBalance, 7600);
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.length, 1);
  const notice = await Notification.findOne(); assert.equal(notice.category, 'Payment Confirmation'); assert.match(notice.message, /2400\.00/);
  assert.match(notice.message, new RegExp(response.body.transactionReference)); assert.equal(id(notice.recipientId), id(student));
  assert.equal((await http(student, financial(request, 'pay'), 'POST', { method: 'Wallet' })).status, 409);
  assert.equal(await FinancialRecord.countDocuments(), 1); assert.equal(await Notification.countDocuments(), 1);
  const list = await http(student, '/api/notifications'); assert.equal(list.status, 200); assert.equal(list.body.unreadCount, 1);
  assert.equal((await http(otherStudent, `/api/notifications/${notice._id}/read`, 'PATCH')).status, 404);
  assert.equal((await http(student, `/api/notifications/${notice._id}/read`, 'PATCH')).status, 200);
  assert.equal((await Notification.findById(notice._id)).isRead, true);
  assert.equal((await http(otherStudent, '/api/notifications')).body.unreadCount, 0);
});
test('91 failed or unauthorized wallet payment sends no success notice', async () => {
  const request = await approved();
  assert.equal((await http(otherStudent, financial(request, 'choice'), 'POST', { choice: 'Pay Now' })).status, 404);
  await http(student, financial(request, 'choice'), 'POST', { choice: 'Pay Now' });
  await User.updateOne({ _id: student._id }, { $set: { walletBalance: 0 } });
  assert.equal((await http(student, financial(request, 'pay'), 'POST', { method: 'Wallet' })).status, 409);
  assert.equal(await Notification.countDocuments(), 0); assert.equal(await FinancialRecord.countDocuments(), 0);
});
test('91 notification failure rolls back wallet debit, course activation and receipt', async () => {
  const request = await approved(); await http(student, financial(request, 'choice'), 'POST', { choice: 'Pay Now' });
  failNotification(); assert.equal((await http(student, financial(request, 'pay'), 'POST', { method: 'Wallet' })).status, 500);
  await assertUnsettled(request);
});
test('92 deferral creates a charge notice, not a paid receipt; repeated choice cannot notify again', async () => {
  const request = await approved(); assert.equal((await http(student, financial(request, 'choice'), 'POST', { choice: 'Defer' })).status, 200);
  const notice = await Notification.findOne(); assert.equal(notice.category, 'Deferred Charge');
  assert.match(notice.message, /amount due, not a paid receipt/); assert.match(notice.message, /2400\.00/);
  assert.equal((await User.findById(student._id)).walletBalance, 10000);
  assert.equal((await http(student, financial(request, 'choice'), 'POST', { choice: 'Defer' })).status, 409);
  assert.equal(await Notification.countDocuments(), 1);
});
test('92 notification failure rolls back deferral and course activation', async () => {
  const request = await approved(); failNotification();
  assert.equal((await http(student, financial(request, 'choice'), 'POST', { choice: 'Defer' })).status, 500); await assertUnsettled(request);
});
async function gateway(success = true) {
  const request = await approved(); request.paymentChoice = 'Pay Now'; await request.save();
  const attempt = await PaymentAttempt.create({ student: student._id, request: request._id, attemptNumber: 1, provider: 'Paymob', status: 'Pending', gatewayReference: 'TEST-ORDER', attemptedAt: new Date() });
  const obj = { amount_cents: 240000, created_at: '2026-11-09T12:00:00Z', currency: 'EGP', error_occured: false, has_parent_transaction: false,
    id: 12345, integration_id: 77, is_3d_secure: true, is_auth: false, is_capture: false, is_refunded: false, is_standalone_payment: true,
    is_voided: false, order: { id: 456, merchant_order_id: 'TEST-ORDER' }, owner: 1, pending: false, source_data: { pan: '1234', sub_type: 'MasterCard', type: 'card' }, success };
  const values = [obj.amount_cents, obj.created_at, obj.currency, obj.error_occured, obj.has_parent_transaction, obj.id, obj.integration_id, obj.is_3d_secure, obj.is_auth, obj.is_capture, obj.is_refunded, obj.is_standalone_payment, obj.is_voided, obj.order.id, obj.owner, obj.pending, obj.source_data.pan, obj.source_data.sub_type, obj.source_data.type, obj.success];
  const hmac = createHmac('sha512', process.env.PAYMOB_HMAC_SECRET).update(values.map(String).join('')).digest('hex');
  return { request, attempt, payload: { obj, hmac } };
}
test('91 signed gateway success creates one notice even when callback is delivered twice', async () => {
  const { payload } = await gateway();
  for (let i = 0; i < 2; i++) { const response = await http(null, '/api/financial/paymob/callback', 'POST', payload); assert.equal(response.status, 200, JSON.stringify(response.body)); }
  assert.equal(await FinancialRecord.countDocuments(), 1); const notice = await Notification.findOne();
  assert.equal(notice.category, 'Payment Confirmation'); assert.match(notice.message, /Paymob.*12345/); assert.equal(await Notification.countDocuments(), 1);
});
test('91 invalid signature and failed gateway callback send no payment confirmation', async () => {
  const { payload } = await gateway(false);
  assert.equal((await http(null, '/api/financial/paymob/callback', 'POST', { ...payload, hmac: '00' })).status, 401);
  assert.equal((await http(null, '/api/financial/paymob/callback', 'POST', payload)).status, 200);
  assert.equal(await Notification.countDocuments(), 0); assert.equal(await FinancialRecord.countDocuments(), 0);
});
test('91 gateway notification failure rolls back settlement and allows callback retry', async () => {
  const { request, attempt, payload } = await gateway(); failNotification();
  assert.equal((await http(null, '/api/financial/paymob/callback', 'POST', payload)).status, 500); await assertUnsettled(request);
  assert.equal((await PaymentAttempt.findById(attempt._id)).status, 'Pending'); mock.restoreAll();
  assert.equal((await http(null, '/api/financial/paymob/callback', 'POST', payload)).status, 200); assert.equal(await Notification.countDocuments(), 1);
});
test('legacy settlement endpoint uses authoritative wallet activation and notification path', async () => {
  const request = await approved();
  assert.equal((await http(coordinator, `/api/extra-hours/requests/${request._id}/settle`, 'POST', { option: 'Wallet' })).status, 403);
  assert.equal((await http(student, `/api/extra-hours/requests/${request._id}/settle`, 'POST', { option: 'Wallet' })).status, 200);
  assert.equal(await Notification.countDocuments(), 1); assert.equal(await FinancialRecord.countDocuments(), 1);
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.length, 1);
});
test('122 distinguishes payment choice from payment completion', () => {
  const workflow = deriveWorkflow(student, schedule, [{ type: 'Extra Hours', status: 'Approved', settlementStatus: 'Awaiting Payment Choice', paymentChoice: 'Pay Now' }]);
  assert.equal(workflow.blockingStep, 'Awaiting Payment Completion');
});
async function slotSubmission(f) {
  // The adjudication fixture does not need a complete timetable. Submission does.
  const lab = f.csenOffering.slots.create({ componentType: 'lab', major: 'Both', groupNumber: '1', tutorialNumber: 'T1', day: 'Thursday', startTime: '12:00', endTime: '13:30', room: 'L1', maxCapacity: 50, assignedStudentCount: 1, remainingCapacity: 49 });
  f.csenOffering.slots.push(lab); await f.csenOffering.save();
  await Schedule.updateOne({ _id: f.s1.schedule._id }, { $push: { assignedSlots: { course: f.csen._id, courseOffering: f.csenOffering._id, slotId: lab._id, componentType: 'lab', major: 'Both', groupNumber: '1', tutorialNumber: 'T1', day: lab.day, startTime: lab.startTime, endTime: lab.endTime, room: lab.room } } });
  await SlotChangeRequest.deleteOne({ _id: f.s1.request._id });
  return http(f.s1.student, '/api/student-slot-changes', 'POST', { scheduleId: id(f.s1.schedule), courseId: id(f.csen), componentType: 'tutorial', currentSlotId: id(f.s1.request.currentSlot.slotId), preferenceNote: 'Prefer Tuesday' });
}
test('119 slot submission and withdrawal notify only the currently assigned advisor', async () => {
  const f = await seedSlotChange(); const submitted = await slotSubmission(f); assert.equal(submitted.status, 201, JSON.stringify(submitted.body));
  let notice = await Notification.findOne(); assert.equal(id(notice.recipientId), id(f.advisorA)); assert.equal(notice.actionLink, '/advisor/slot-changes');
  assert.match(notice.message, /Sara Student.*64-10001.*submitted/);
  await User.updateOne({ _id: f.s1.student._id }, { $set: { assignedAdvisor: f.advisorB._id } });
  const path = `/api/slot-change-adjudication/requests/${submitted.body.request.id}/withdraw`;
  assert.equal((await http(f.s1.student, path, 'POST')).status, 200);
  notice = await Notification.findOne({ recipientId: f.advisorB._id }); assert.match(notice.message, /withdrew/);
  assert.equal((await http(f.s1.student, path, 'POST')).status, 409); assert.equal(await Notification.countDocuments(), 2);
});
test('119 notification failure rolls back slot submission and withdrawal', async () => {
  const f = await seedSlotChange(); failNotification();
  assert.equal((await slotSubmission(f)).status, 500);
  assert.equal(await SlotChangeRequest.countDocuments({ student: f.s1.student._id }), 0);
  const path = `/api/slot-change-adjudication/requests/${f.s2.request._id}/withdraw`;
  assert.equal((await http(f.s2.student, path, 'POST')).status, 500);
  assert.equal((await SlotChangeRequest.findById(f.s2.request._id)).status, 'Pending');
});
test('119 unassigned or inactive advisors receive no slot notices', async () => {
  const f = await seedSlotChange(); await User.updateOne({ _id: f.advisorA._id }, { $set: { isAdvisingActive: false } });
  assert.equal((await slotSubmission(f)).status, 201);
  assert.equal((await http(f.s4.student, `/api/slot-change-adjudication/requests/${f.s4.request._id}/withdraw`, 'POST')).status, 200);
  assert.equal(await Notification.countDocuments(), 0);
});
