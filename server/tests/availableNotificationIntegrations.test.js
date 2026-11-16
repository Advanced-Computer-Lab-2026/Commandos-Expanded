import { test, before, beforeEach, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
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
import FinancialReversalRequest from '../models/FinancialReversalRequest.js';
import { seedSlotChange } from './helpers/slotChangeApp.js';
import { deriveWorkflow, listWorkflowDashboard } from '../services/workflowDashboardService.js';

let database, server, base, advisor, otherAdvisor, coordinator, student, otherStudent, term, course, schedule;
const id = value => String(value?._id ?? value);
const savedSecret = process.env.JWT_SECRET;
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
  process.env.JWT_SECRET = 'integration-test-only';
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
});
async function http(actor, path, method = 'GET', body) {
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${jwt.sign({ id: id(actor) }, process.env.JWT_SECRET)}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: response.status, body: data };
}
async function useNormalAllowance() {
  const draft = await Schedule.findById(schedule._id);
  if (!draft.selectedCourses.length) await Schedule.updateOne({ _id: schedule._id }, { $set: {
    selectedCourses: [{ course: new mongoose.Types.ObjectId(), courseCode: 'BASE500', creditHours: 30 }],
    totalRegisteredHours: 30, remainingCreditHours: 0,
  } });
}
async function submit(actor = advisor) {
  await useNormalAllowance();
  return http(actor, '/api/extra-hours/requests', 'POST', { studentId: id(student), termId: id(term), courses: [{ courseId: id(course) }] });
}
const financial = (request, action) => `/api/financial/me/extra-hours/${id(request)}/${action}`;
const recordsPath = '/api/financial/records';
async function approved() {
  await useNormalAllowance();
  return ExtraHoursRequest.create({ student: student._id, advisor: advisor._id, term: term._id,
    requestedCourses: [{ course: course._id, courseCode: course.code, courseName: course.name, creditHours: 3, pricePerHour: 800, subtotal: 2400 }],
    totalRequestedHours: 3, totalCost: 2400, coordinatorDecision: 'Approved', settlementStatus: 'Awaiting Payment Choice' });
}
function failNotification() { mock.method(Notification, 'updateOne', async () => { throw new Error('Injected notification failure'); }); }

test('90/93 a repeated Pay Now choice preserves a failed gateway attempt and its retry', async () => {
  const request = await approved();
  const choose = choice => http(student, financial(request, 'choice'), 'POST', { choice });
  assert.equal((await choose('Pay Now')).status, 200);
  const payment = scenario => ({ method: 'Sandbox Gateway', scenario });
  assert.equal((await http(student, financial(request, 'pay'), 'POST', payment('cancelled'))).status, 200);
  const repeated = await choose('Pay Now');
  assert.equal(repeated.body.settlementStatus, 'Failed');
  assert.equal(repeated.body.settlementOption, 'Payment Gateway');
  assert.equal((await http(student, financial(request, 'retry'), 'POST', payment('approved'))).status, 200);
  assert.equal(await FinancialRecord.countDocuments({ request: request._id }), 1);
  assert.equal((await User.findById(student._id)).walletBalance, 10000);
});

for (const deferred of [false, true]) {
  test(`94/97 ${deferred ? 'deferred confirmation' : 'wallet receipt'} downloads as an owned PDF and appears in history`, async () => {
    if (deferred) {
      const start = +term.termEndDate + 86400000;
      await AcademicTerm.create({ name: 'Next Spring', academicYear: term.academicYear, season: 'Spring',
        termStartDate: new Date(start), termEndDate: new Date(start + 90 * 86400000),
        teachingStartDate: new Date(start), teachingEndDate: new Date(start + 89 * 86400000),
        advisingDeadline: new Date(start + 7 * 86400000), normalStudentSwapDeadline: new Date(start + 7 * 86400000) });
    }
    const request = await approved();
    assert.equal((await http(student, financial(request, 'choice'), 'POST', { choice: deferred ? 'Defer' : 'Pay Now' })).status, 200);
    if (!deferred) assert.equal((await http(student, financial(request, 'pay'), 'POST', { method: 'Wallet' })).status, 200);
    const record = await FinancialRecord.findOne({ request: request._id });
    const path = '/api/financial/me/documents/' + id(record);
    const detail = await http(student, path);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.paid, !deferred);
    if (deferred) {
      assert.equal(detail.body.installment, `Next Spring (${term.academicYear})`);
      assert.ok(detail.body.confirmationDate);
      assert.equal(detail.body.amount, 2400);
      assert.equal((await User.findById(student._id)).walletBalance, 10000);
    } else {
      assert.equal(detail.body.paymentMethod, 'Student wallet');
      assert.equal(detail.body.transactionReference, record.transactionReference);
    }
    const pdf = await fetch(base + path + '.pdf', { headers: {
      Authorization: 'Bearer ' + jwt.sign({ id: id(student) }, process.env.JWT_SECRET),
    } });
    assert.equal(pdf.status, 200);
    assert.match(pdf.headers.get('content-type'), /^application\/pdf/);
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
    assert.equal((await http(otherStudent, path + '.pdf')).status, 404);
    const history = (await http(student, '/api/financial/me/history')).body.items;
    assert.deepEqual(history.map(item => [item.id, item.settlementOption, item.status]),
      [[id(record), deferred ? 'Deferred Installment' : 'Wallet', deferred ? 'Deferred' : 'Completed']]);
  });
}

test('98–101 and 127: staff list, find by each reference, filter by Cairo date, open details, and export all matches', async () => {
  const admin = await user('Administrator', 'Administrator');
  const request = await approved();
  const other = await approved();
  const common = { student: student._id, amount: 2400 };
  const receipt = await FinancialRecord.create({ ...common, request: request._id, settlementOption: 'Wallet',
    recordType: 'Payment Receipt', status: 'Completed', transactionReference: 'WAL-Ab[12]', confirmationDate: new Date('2026-11-09T22:30:00Z') });
  const deferred = await FinancialRecord.create({ ...common, student: otherStudent._id, request: other._id, settlementOption: 'Deferred Installment',
    recordType: 'Deferred-Payment Confirmation', status: 'Deferred', deferredChargeReference: 'DEF-Bc123', createdAt: new Date('2026-11-09T12:00:00Z') });
  assert.equal((await http(null, recordsPath)).status, 401);
  for (const actor of [advisor, student]) {
    for (const path of [recordsPath, recordsPath + '/export', recordsPath + '/' + id(receipt)]) {
      assert.equal((await http(actor, path)).status, 403);
    }
  }
  for (const actor of [coordinator, admin]) {
    const list = await http(actor, recordsPath);
    assert.equal(list.status, 200, JSON.stringify(list.body));
    assert.equal(list.body.total, 2);
    assert.deepEqual(list.body.items.map(item => item.id), [id(receipt), id(deferred)]);
  }
  for (const [search, expected] of [['64-1234', receipt], [id(request), receipt], [id(request).slice(-10), receipt], [id(request).toUpperCase(), receipt], ['wal-ab[12]', receipt], ['def-bc123', deferred]]) {
    const found = await http(coordinator, recordsPath + '?search=' + encodeURIComponent(search));
    assert.equal(found.status, 200, JSON.stringify(found.body));
    assert.deepEqual(found.body.items.map(item => item.id), [id(expected)]);
  }
  for (const actor of [coordinator, admin]) {
    const exactDay = await http(actor, recordsPath + '?date=2026-11-10');
    assert.equal(exactDay.status, 200); assert.deepEqual(exactDay.body.items.map(item => item.id), [id(receipt)], 'matches the displayed Cairo calendar day');
    assert.equal((await http(actor, recordsPath + '?date=2026-11-11')).body.total, 0);
    assert.equal((await http(actor, recordsPath + '?date=2026-02-30')).status, 400);
    const dateAndRequest = await http(actor, recordsPath + '?date=2026-11-10&search=' + id(request).slice(-10) + '&status=Completed&status=Refunded');
    assert.equal(dateAndRequest.status, 200); assert.deepEqual(dateAndRequest.body.items.map(item => item.id), [id(receipt)]);
    const csvDay = await http(actor, recordsPath + '/export?date=2026-11-10&search=' + id(request).slice(-10));
    assert.equal(csvDay.status, 200); assert.ok(csvDay.body.includes('WAL-Ab[12]')); assert.ok(!csvDay.body.includes('DEF-Bc123'));
  }
  const combined = '?startDate=2026-11-10&endDate=2026-11-10&settlementOption=Wallet&status=Completed';
  const multiple = '?settlementOption=Wallet&settlementOption=Deferred%20Installment&status=Completed&status=Deferred';
  for (const actor of [admin, coordinator]) {
    const multiResult = await http(actor, recordsPath + multiple);
    assert.equal(multiResult.status, 200); assert.equal(multiResult.body.total, 2);
    const searched = await http(actor, recordsPath + multiple + '&search=DEF-Bc123');
    assert.equal(searched.status, 200); assert.deepEqual(searched.body.items.map(item => item.id), [id(deferred)]);
    const dated = await http(actor, recordsPath + multiple + '&startDate=2026-11-10&endDate=2026-11-10');
    assert.equal(dated.status, 200); assert.deepEqual(dated.body.items.map(item => item.id), [id(receipt)]);
    const exportBoth = await http(actor, recordsPath + '/export' + multiple);
    assert.equal(exportBoth.status, 200); assert.ok(exportBoth.body.includes('WAL-Ab[12]')); assert.ok(exportBoth.body.includes('DEF-Bc123'));
    assert.equal((await http(actor, recordsPath + '?status=Completed&status=unknown')).status, 400);
    assert.equal((await http(actor, recordsPath + '?settlementOption=Wallet&settlementOption=unknown')).status, 400);
  }
  const filtered = await http(admin, recordsPath + combined);
  assert.equal(filtered.status, 200, JSON.stringify(filtered.body));
  assert.deepEqual(filtered.body.items.map(item => item.id), [id(receipt)]);
  assert.equal((await http(admin, recordsPath + '?endDate=2026-11-09')).body.items[0].id, id(deferred));
  for (const query of ['?startDate=2026-02-30', '?startDate=2026-11-10&endDate=2026-11-09', '?status=unknown', '?page=-1']) {
    assert.equal((await http(admin, recordsPath + query)).status, 400);
  }
  const detail = await http(admin, recordsPath + '/' + id(receipt));
  assert.equal(detail.status, 200, JSON.stringify(detail.body));
  assert.deepEqual(detail.body.student, { name: student.fullName, studentId: '64-1234' });
  assert.equal(detail.body.request.courses[0].courseCode, course.code);
  assert.equal((await http(admin, recordsPath + '/' + new mongoose.Types.ObjectId())).status, 404);

  await User.updateOne({ _id: student._id }, { $set: { fullName: '=FORMULA("sample")' } });
  await FinancialRecord.insertMany(Array.from({ length: 20 }, (_, index) => ({
    ...common, request: request._id, settlementOption: 'Wallet', recordType: 'Payment Receipt', status: 'Completed',
    transactionReference: 'WAL-extra-' + index, confirmationDate: new Date('2026-11-09T22:30:00Z'),
  })));
  assert.equal((await http(admin, recordsPath + combined)).body.items.length, 20);
  const csv = await http(admin, recordsPath + '/export' + combined + '&page=2');
  assert.equal(csv.status, 200);
  assert.equal(csv.body.trim().split('\r\n').length, 22);
  assert.ok(csv.body.includes('"\'=FORMULA(""sample"")"'));
  assert.ok(!csv.body.includes('DEF-Bc123'));
});

test('102 refunds once under concurrent staff submissions and removes only the cancelled schedule additions', async () => {
  const admin = await user('Administrator', 'Administrator');
  const request = await approved();
  await Schedule.updateOne({ _id: schedule._id }, { $set: { 'selectedCourses.0.creditHours': 26 } });
  await Schedule.updateOne({ _id: schedule._id }, { $push: { selectedCourses: {
    course: new mongoose.Types.ObjectId(), courseCode: 'KEEP 101', creditHours: 4,
  } }, $set: { totalRegisteredHours: 30, remainingCreditHours: 0 } });
  assert.equal((await http(student, financial(request, 'choice'), 'POST', { choice: 'Pay Now' })).status, 200);
  assert.equal((await http(student, financial(request, 'pay'), 'POST', { method: 'Wallet' })).status, 200);
  assert.equal(id((await Schedule.findById(schedule._id)).selectedCourses.find(row => row.extraHoursRequest).extraHoursRequest), id(request));
  const receipt = await FinancialRecord.findOne({ request: request._id, recordType: 'Payment Receipt' });
  const path = recordsPath + '/' + id(receipt);
  const availability = await http(coordinator, path);
  assert.equal(availability.body.reversalAvailability?.action, 'refund', JSON.stringify(availability.body));
  assert.equal((await http(advisor, path + '/reverse', 'POST', { reason: 'No access' })).status, 403);
  assert.equal((await http(coordinator, path + '/reverse', 'POST', { reason: '  ' })).status, 400);

  const results = await Promise.all([coordinator, admin].map(actor =>
    http(actor, path + '/reverse', 'POST', { reason: 'Cancelled before processing' })));
  assert.deepEqual(results.map(result => result.status).sort(), [200, 409], JSON.stringify(results));
  assert.equal((await User.findById(student._id)).walletBalance, 10000);
  const updated = await Schedule.findById(schedule._id);
  assert.deepEqual(updated.selectedCourses.map(item => item.courseCode), ['BASE500', 'KEEP 101']);
  assert.equal(updated.totalRegisteredHours, 30);
  assert.equal(updated.allowedCreditHours, 30);
  assert.equal(updated.remainingCreditHours, 0);
  assert.equal(updated.version, 3);
  const cancelled = await ExtraHoursRequest.findById(request._id);
  assert.equal(cancelled.isHoursActivated, false);
  assert.equal(cancelled.settlementStatus, 'Refunded');
  assert.equal(await FinancialRecord.countDocuments({ request: request._id, recordType: 'Refund' }), 1);
  assert.equal(await Notification.countDocuments({ recipientId: student._id, category: 'Refund' }), 1);
  const after = await http(admin, path);
  assert.equal(after.body.status, 'Refunded');
  assert.equal(after.body.reversal.reason, 'Cancelled before processing');
  assert.equal(after.body.reversalAvailability.action, null);
  const wallet = await http(student, '/api/financial/me/wallet');
  assert.deepEqual(wallet.body.transactions.map(item => item.type), ['Refund credit', 'Payment debit']);
});

test('102 refuses processed schedules and cancels an unpaid deferred charge without adding wallet credit', async () => {
  const request = await approved();
  assert.equal((await http(student, financial(request, 'choice'), 'POST', { choice: 'Defer' })).status, 200);
  const charge = await FinancialRecord.findOne({ request: request._id });
  const path = recordsPath + '/' + id(charge);
  const reverse = () => http(coordinator, path + '/reverse', 'POST', { reason: 'Cancelled before processing' });
  await Schedule.updateOne({ _id: schedule._id }, { $set: { status: 'Processed', processedAt: new Date() } });
  assert.equal((await reverse()).status, 409);
  assert.equal((await FinancialRecord.findById(charge._id)).status, 'Deferred');
  assert.equal((await ExtraHoursRequest.findById(request._id)).isHoursActivated, true);
  await Schedule.updateOne({ _id: schedule._id }, { $set: { status: 'Draft', processedAt: null } });
  const result = await reverse();
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal((await reverse()).status, 409);
  assert.equal((await User.findById(student._id)).walletBalance, 10000);
  const closed = await ExtraHoursRequest.findById(request._id);
  assert.equal(closed.settlementStatus, 'Cancelled');
  assert.equal(closed.nextInstallmentTerm, null);
  assert.equal(closed.isHoursActivated, false);
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.filter(row => row.extraHoursRequest).length, 0);
  assert.equal((await FinancialRecord.findById(charge._id)).status, 'Cancelled');
  const cancellation = await FinancialRecord.findOne({ request: request._id, recordType: 'Charge Cancellation' });
  assert.equal(cancellation.deferredChargeReference, charge.deferredChargeReference);
  assert.equal(cancellation.linkedInstallmentTerm, charge.linkedInstallmentTerm);
  assert.equal((await http(student, '/api/financial/me/documents/' + id(charge))).status, 409);
});

test('102 rolls back refund, record, request, and draft changes when a transaction step fails', async () => {
  const request = await approved();
  assert.equal((await http(student, financial(request, 'choice'), 'POST', { choice: 'Pay Now' })).status, 200);
  assert.equal((await http(student, financial(request, 'pay'), 'POST', { method: 'Wallet' })).status, 200);
  const receipt = await FinancialRecord.findOne({ request: request._id });
  failNotification();
  assert.equal((await http(coordinator, recordsPath + '/' + id(receipt) + '/reverse', 'POST', { reason: 'Cancelled' })).status, 500);
  assert.equal((await User.findById(student._id)).walletBalance, 7600);
  assert.equal((await FinancialRecord.findById(receipt._id)).status, 'Completed');
  assert.equal(await FinancialRecord.countDocuments({ request: request._id }), 1);
  assert.equal((await ExtraHoursRequest.findById(request._id)).isHoursActivated, true);
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.filter(row => row.extraHoursRequest).length, 1);
});
async function assertUnsettled(request) {
  assert.equal((await User.findById(student._id)).walletBalance, 10000);
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.filter(row => row.extraHoursRequest).length, 0);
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
  const results = await Promise.all(['Approved', 'Rejected'].map(decision => http(coordinator, path, 'PATCH', { decision, note: 'Reviewed for concurrency test' })));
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
  assert.equal((await http(coordinator, `/api/extra-hours/requests/${created.body._id}/decide`, 'PATCH', { decision: 'Approved', note: 'Reviewed for rollback test' })).status, 500);
  assert.equal((await ExtraHoursRequest.findById(created.body._id)).coordinatorDecision, 'Pending');
});
test('87 decision racing advisor withdrawal cannot leave a stale decision notice', async () => {
  const created = await submit(); await Notification.deleteMany({});
  const path = `/api/extra-hours/requests/${created.body._id}`;
  const results = await Promise.all([http(coordinator, `${path}/decide`, 'PATCH', { decision: 'Approved', note: 'Reviewed for concurrency test' }), http(advisor, `${path}/withdraw`, 'PATCH')]);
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
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.filter(row => row.extraHoursRequest).length, 1);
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
async function sandboxPayment(request, scenario = 'approved') {
  await http(student, financial(request, 'choice'), 'POST', { choice: 'Pay Now' });
  return http(student, financial(request, 'pay'), 'POST', { method: 'Sandbox Gateway', scenario });
}
test('91 approved sandbox card creates a paid receipt and notification', async () => {
  const request = await approved();
  const response = await sandboxPayment(request);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(await FinancialRecord.countDocuments({ request: request._id, recordType: 'Payment Receipt' }), 1);
  assert.equal((await Notification.findOne()).category, 'Payment Confirmation');
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.filter(row => row.extraHoursRequest).length, 1);
});
test('91 sandbox reset releases its reserved draft seat and keeps the base allowance', async () => {
  const offering = await CourseOffering.findOne({ course: course._id, term: term._id });
  offering.slots.push({ componentType: 'lecture', major: 'Both', groupNumber: '1',
    day: 'Thursday', startTime: '12:00', endTime: '13:30', room: 'L1', maxCapacity: 50,
    assignedStudentCount: 2, remainingCapacity: 48 });
  await offering.save();
  const request = await approved();
  assert.equal((await sandboxPayment(request)).status, 200);
  // Settlement reserves exactly one seat and keeps the canonical base allowance.
  assert.equal((await CourseOffering.findById(offering._id)).slots[0].assignedStudentCount, 3);
  await Schedule.updateOne({ _id: schedule._id }, { $set: { 'assignedSlots.0.capacityReserved': true, allowedCreditHours: 30 } });
  await User.updateOne({ _id: student._id }, { $set: { creditHourAllowance: 30 } });
  const response = await http(student, financial(request, 'reset-sandbox'), 'POST');
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.settlementStatus, 'Awaiting Payment Choice');
  const saved = await Schedule.findById(schedule._id);
  assert.equal(saved.assignedSlots.length, 0);
  assert.equal(saved.selectedCourses.length, 1);
  const [slot] = (await CourseOffering.findById(offering._id)).slots;
  assert.deepEqual([slot.assignedStudentCount, slot.remainingCapacity], [2, 48]);
  assert.equal(saved.allowedCreditHours, 30);
  assert.equal(saved.remainingCreditHours, 0);
  const owner = await User.findById(student._id);
  assert.equal(owner.creditHourAllowance, 30);
  assert.equal(owner.walletBalance, 10000);
  assert.equal(await PaymentAttempt.countDocuments({ request: request._id }), 1);
});

test('sandbox reset releases reserved seats once and restores the canonical hour budget', async () => {
  const offering = await CourseOffering.findOne({ course: course._id, term: term._id });
  offering.slots.push({ componentType: 'lecture', major: 'Both', groupNumber: '1', day: 'Thursday',
    startTime: '12:00', endTime: '13:30', room: 'L1', maxCapacity: 50, assignedStudentCount: 2, remainingCapacity: 48 });
  await offering.save();
  const request = await approved(); assert.equal((await sandboxPayment(request)).status, 200);
  const stored = await Schedule.findById(schedule._id);
  stored.assignedSlots[0].capacityReserved = true;
  // The draft builder stores the base allowance, not base plus approved extra.
  stored.allowedCreditHours = 30; await stored.save();
  assert.equal((await http(student, financial(request, 'reset-sandbox'), 'POST')).status, 200);
  const reset = await Schedule.findById(schedule._id);
  assert.equal(reset.allowedCreditHours, 30); assert.equal(reset.remainingCreditHours, 0);
  assert.equal(reset.totalRegisteredHours, 30); assert.equal(reset.assignedSlots.length, 0);
  assert.equal((await User.findById(student._id)).creditHourAllowance, 30);
  assert.equal((await CourseOffering.findById(offering._id)).slots[0].assignedStudentCount, 2);
  assert.equal((await CourseOffering.findById(offering._id)).slots[0].remainingCapacity, 48);
  assert.equal((await FinancialRecord.findOne({ request: request._id })).status, 'Cancelled');
  assert.equal(await Notification.countDocuments({ recipientId: student._id }), 0);
  assert.equal((await http(student, financial(request, 'reset-sandbox'), 'POST')).status, 200);
  assert.equal((await CourseOffering.findById(offering._id)).slots[0].assignedStudentCount, 2);
  assert.equal((await sandboxPayment(request)).status, 200);
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.filter(row => row.extraHoursRequest).length, 1);
});

test('sandbox reset rolls back all changes if a reserved seat cannot be released', async () => {
  const request = await approved(); await sandboxPayment(request);
  await Schedule.updateOne({ _id: schedule._id }, { $push: { assignedSlots: {
    course: course._id, courseOffering: new mongoose.Types.ObjectId(), slotId: new mongoose.Types.ObjectId(), componentType: 'lecture',
    major: 'Both', groupNumber: '1', day: 'Thursday', startTime: '12:00', endTime: '13:30', room: 'L1', capacityReserved: true,
  } } });
  assert.equal((await http(student, financial(request, 'reset-sandbox'), 'POST')).status, 409);
  assert.equal((await ExtraHoursRequest.findById(request._id)).settlementStatus, 'Paid');
  assert.equal((await FinancialRecord.findOne({ request: request._id })).status, 'Completed');
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.filter(row => row.extraHoursRequest).length, 1);
  assert.equal(await Notification.countDocuments({ recipientId: student._id }), 1);
});

test('sandbox reset cannot reset another student, a wallet payment or a processed/reopened schedule', async () => {
  const request = await approved(); await sandboxPayment(request);
  assert.equal((await http(otherStudent, financial(request, 'reset-sandbox'), 'POST')).status, 404);
  await Schedule.updateOne({ _id: schedule._id }, { $set: { processedAt: new Date(), reopeningReason: 'Reopened after processing' } });
  assert.equal((await http(student, financial(request, 'reset-sandbox'), 'POST')).status, 409);
  await Schedule.updateOne({ _id: schedule._id }, { $set: { processedAt: null, reopeningReason: null } });
  await FinancialRecord.updateOne({ request: request._id }, { $set: { paymentMethod: 'Student wallet' } });
  assert.equal((await http(student, financial(request, 'reset-sandbox'), 'POST')).status, 409);
});

test('sandbox reset handles failed attempts and stays unavailable in production', async () => {
  const request = await approved(); await sandboxPayment(request, 'declined');
  const previous = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    assert.equal((await http(student, financial(request, 'reset-sandbox'), 'POST')).status, 404);
  } finally { if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous; }
  assert.equal((await http(student, financial(request, 'reset-sandbox'), 'POST')).status, 200);
  assert.equal((await ExtraHoursRequest.findById(request._id)).isHoursActivated, false);
});

test('schedule-validation router is mounted, staff-scoped and rejects invalid ready transitions', async () => {
  const path = `/api/schedule-validation/students/${student._id}/draft`;
  assert.equal((await http(student, path)).status, 403);
  const validation = await http(advisor, path); assert.equal(validation.status, 200, JSON.stringify(validation.body));
  assert.equal(validation.body.valid, false);
  assert.ok(validation.body.issues.some(issue => issue.code === 'EMPTY_SCHEDULE'));
  assert.equal((await http(advisor, path + '/ready-for-review', 'POST', { expectedVersion: schedule.version })).status, 409);
});
test('102 cancels simulated receipts and releases the reserved seat without issuing wallet credit', async () => {
  const offering = await CourseOffering.findOne({ course: course._id, term: term._id });
  offering.slots.push({ componentType: 'lecture', major: 'Both', groupNumber: '1',
    day: 'Thursday', startTime: '12:00', endTime: '13:30', room: 'L1', maxCapacity: 50,
    assignedStudentCount: 2, remainingCapacity: 48 });
  await offering.save();
  const request = await approved();
  const response = await sandboxPayment(request);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  const replay = await http(student, financial(request, 'pay'), 'POST', { method: 'Sandbox Gateway', scenario: 'approved' });
  assert.equal(replay.status, 200, JSON.stringify(replay.body));
  assert.equal(await FinancialRecord.countDocuments({ request: request._id, status: 'Completed' }), 2);
  const receipt = await FinancialRecord.findOne({ request: request._id });
  assert.equal(receipt.settlementOption, 'Payment Gateway');
  assert.equal((await User.findById(student._id)).walletBalance, 10000);
  assert.equal((await CourseOffering.findById(offering._id)).slots[0].assignedStudentCount, 3);
  const detail = await http(coordinator, recordsPath + '/' + id(receipt));
  assert.equal(detail.body.reversalAvailability.action, 'cancel-sandbox');
  const reversed = await http(coordinator, recordsPath + '/' + id(receipt) + '/reverse', 'POST', { reason: 'Cancelled before processing' });
  assert.equal(reversed.status, 200, JSON.stringify(reversed.body));
  assert.equal(reversed.body.status, 'Cancelled');
  assert.equal((await User.findById(student._id)).walletBalance, 10000);
  assert.equal((await ExtraHoursRequest.findById(request._id)).isHoursActivated, false);
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.filter(row => row.extraHoursRequest).length, 0);
  assert.equal((await Schedule.findById(schedule._id)).assignedSlots.length, 0);
  const [slot] = (await CourseOffering.findById(offering._id)).slots;
  assert.equal(slot.assignedStudentCount, 2);
  assert.equal(slot.remainingCapacity, 48);
  const wallet = await http(student, '/api/financial/me/wallet');
  assert.deepEqual(wallet.body.transactions, []);
  assert.equal(await FinancialRecord.countDocuments({ request: request._id, recordType: 'Refund' }), 0);
  assert.equal(await FinancialRecord.countDocuments({ request: request._id, recordType: 'Payment Receipt', status: 'Cancelled' }), 2);
  assert.equal(await FinancialRecord.countDocuments({ request: request._id, recordType: 'Charge Cancellation' }), 1);
  assert.equal(await Notification.countDocuments({ recipientId: student._id, category: 'Refund' }), 0);
  const sibling = await FinancialRecord.findOne({ _id: { $ne: receipt._id }, request: request._id, recordType: 'Payment Receipt' });
  assert.equal((await http(coordinator, recordsPath + '/' + id(sibling) + '/reverse', 'POST', { reason: 'Duplicate reversal' })).status, 409);
});
test('91 declined sandbox card does not apply courses or send payment confirmation', async () => {
  const request = await approved();
  const response = await sandboxPayment(request, 'declined');
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(await Notification.countDocuments(), 0); assert.equal(await FinancialRecord.countDocuments(), 0);
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.filter(row => row.extraHoursRequest).length, 0);
});
test('91 sandbox notification failure rolls back payment and permits retry', async () => {
  const request = await approved();
  await http(student, financial(request, 'choice'), 'POST', { choice: 'Pay Now' });
  failNotification();
  assert.equal((await http(student, financial(request, 'pay'), 'POST', { method: 'Sandbox Gateway', scenario: 'approved' })).status, 500);
  await assertUnsettled(request); mock.restoreAll();
  assert.equal((await http(student, financial(request, 'pay'), 'POST', { method: 'Sandbox Gateway', scenario: 'approved' })).status, 200);
  assert.equal(await Notification.countDocuments(), 1);
});
test('legacy settlement endpoint uses authoritative wallet activation and notification path', async () => {
  const request = await approved();
  assert.equal((await http(coordinator, `/api/extra-hours/requests/${request._id}/settle`, 'POST', { option: 'Wallet' })).status, 403);
  assert.equal((await http(student, `/api/extra-hours/requests/${request._id}/settle`, 'POST', { option: 'Wallet' })).status, 200);
  assert.equal(await Notification.countDocuments(), 1); assert.equal(await FinancialRecord.countDocuments(), 1);
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.filter(row => row.extraHoursRequest).length, 1);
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

test('6/59/122 directory, details, overview and profile agree on settlement and reversal workflow', async () => {
  const request = await approved();
  const assertWorkflow = async expected => {
    const directory = await http(coordinator, '/api/student-details?search=64-1234');
    const dashboard = await http(coordinator, '/api/workflow-dashboard?search=64-1234');
    const detail = await http(coordinator, '/api/student-details/'+id(student));
    const overview = await http(advisor, '/api/advising-overview/student/'+id(student)+'/overview');
    const profile = await http(student, '/api/profile/me');
    for (const response of [directory, dashboard, detail, overview, profile]) assert.equal(response.status, 200, JSON.stringify(response.body));
    for (const row of [directory.body.items[0], dashboard.body.items[0], detail.body.student, overview.body]) {
      assert.equal(row.workflowStatus, expected);
      assert.equal(row.blockingStep || 'None', dashboard.body.items[0].blockingStep);
    }
    assert.equal(profile.body.data.scheduleStatus, expected);
  };
  await User.updateOne({ _id: student._id }, { $set: { workflowStatus: 'Processed' } });
  await assertWorkflow('Awaiting Payment Choice');
  await ExtraHoursRequest.updateOne({ _id: request._id }, { $set: { settlementStatus: 'Deferred to Next Installment', isHoursActivated: true } });
  await assertWorkflow('Deferred to Next Installment');
  await FinancialReversalRequest.collection.insertOne({ student: student._id, term: term._id,
    request: request._id, financialRecord: new mongoose.Types.ObjectId(), status: 'Pending', updatedAt: new Date() });
  await assertWorkflow('Pending Approval');
  const filtered = await http(coordinator, '/api/student-details?status=Pending%20Approval&blockingStep=Awaiting%20Coordinator%20Approval');
  assert.equal(filtered.body.total, 1);
  await Schedule.updateOne({ _id: schedule._id }, { $set: { status: 'Processed' } });
  await assertWorkflow('Processed');
});

test('settlement documents expose own pending reversal once and clear it after a decision', async () => {
  const request = await approved();
  await http(student, financial(request, 'choice'), 'POST', { choice: 'Pay Now' });
  assert.equal((await http(student, financial(request, 'pay'), 'POST', { method: 'Wallet' })).status, 200);
  const record = await FinancialRecord.findOne({ request: request._id });
  const path = `/api/financial/me/documents/${record._id}/reversal-request`;
  const submitted = await http(student, path, 'POST', { reason: 'Cancel optional course' });
  assert.equal(submitted.status, 201, JSON.stringify(submitted.body));
  const pendingId = submitted.body._id;
  const list = () => http(student, '/api/financial/me/extra-hours');
  let response = await list();
  const document = response.body.requests[0].records[0];
  assert.deepEqual(document.pendingReversal, { id: pendingId, status: 'Pending' });
  assert.equal((await http(student, path, 'POST', { reason: 'Repeated request' })).status, 409);
  const foreign = await http(otherStudent, '/api/financial/me/extra-hours');
  assert.ok(!JSON.stringify(foreign.body).includes(pendingId));
  assert.equal((await http(coordinator, `/api/financial/reversal-requests/${pendingId}/decision`, 'POST', { decision: 'Rejected', note: 'Charge remains valid' })).status, 200);
  response = await list();
  assert.equal(response.body.requests[0].records[0].pendingReversal, null);
});
