import { before, beforeEach, after, afterEach, test, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import nodemailer from 'nodemailer';
import bcrypt from 'bcryptjs';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import Notification from '../models/Notification.js';
import ProbationEmailDelivery from '../models/ProbationEmailDelivery.js';
import { runDeadlineReminders, runProbationWarnings } from '../services/notificationJobsService.js';
import { sendDeadlineRemindersOnLogin, sendDeadlineReminderEmail } from '../services/deadlineLoginReminderService.js';
import { login } from '../controllers/authController.js';
import { notifyCoordinators } from '../services/coordinatorNotificationService.js';
import { sendProbationWarningEmail } from '../services/probationEmailService.js';
import { requestMandatoryRemoval, BachelorProjectSelection } from '../services/bachelorProjectService.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import MandatoryRemovalRequest from '../models/MandatoryRemovalRequest.js';
import ActivityLog from '../models/ActivityLog.js';

let database, advisor, coordinator, student, term, assessment;
// Keep fixture deadlines ahead of the real clock used by schedule write hooks.
const now = new Date();
const DAY = 86400000;
const env = { ...process.env };
const user = (name, role, extra = {}) => User.create({ fullName: name, role, password: 'test-only', email: `${name.toLowerCase()}@${role.includes('Student') ? 'student.' : ''}guc.edu.eg`, ...extra });
const createTerm = (name, extra = {}) => AcademicTerm.create({ name, academicYear: '2026/2027', season: 'Winter',
  termStartDate: new Date(now.getTime() - 30 * DAY), termEndDate: new Date(now.getTime() + 60 * DAY),
  teachingStartDate: new Date(now.getTime() - 20 * DAY), teachingEndDate: new Date(now.getTime() + 50 * DAY),
  advisingDeadline: new Date(now.getTime() + 7 * DAY), normalStudentSwapDeadline: new Date(now.getTime() + 7 * DAY), ...extra });
const createSchedule = (extra = {}) => Schedule.create({ student: student._id, term: term._id, scheduleType: 'Advising', status: 'Draft', allowedCreditHours: 34, ...extra });

before(async () => {
  database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(database.getUri());
  await Promise.all([User, AcademicTerm, Schedule, Notification, ProbationEmailDelivery, Course, CourseOffering,
    ExtraHoursRequest, MandatoryRemovalRequest, ActivityLog, BachelorProjectSelection].map(m => m.init()));
});
beforeEach(async () => {
  process.env.EMAIL_RECIPIENT_ALLOWLIST = 'advisor@guc.edu.eg,coordinator@guc.edu.eg,student@student.guc.edu.eg';
  await Promise.all(Object.values(mongoose.connection.collections).map(c => c.deleteMany({})));
  advisor = await user('Advisor', 'Advisor');
  coordinator = await user('Coordinator', 'Coordinator');
  term = await createTerm('Current', { isCurrent: true });
  assessment = await createTerm('Completed', { termEndDate: new Date(now.getTime() - DAY), isCurrent: false });
  student = await user('Student', 'Advising Student', { studentId: '64-12345', assignedAdvisor: advisor._id,
    academicStanding: 'Probation', consecutiveProbationCount: 2, probationAssessmentTerm: assessment._id });
});
afterEach(() => { mock.restoreAll(); for (const key of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM', 'EMAIL_RECIPIENT_ALLOWLIST']) {
  if (env[key] === undefined) delete process.env[key]; else process.env[key] = env[key];
} });
after(async () => { await mongoose.disconnect(); if (database) await database.stop(); });

test('118 sends once for a completed, tagged probation assessment, including concurrent scans', async () => {
  const sent = [];
  await Promise.all([runProbationWarnings(now, async s => sent.push(s.email)), runProbationWarnings(now, async s => sent.push(s.email))]);
  await runProbationWarnings(new Date(now.getTime() + DAY), async s => sent.push(s.email));
  assert.deepEqual(sent, [student.email]);
  const job = await ProbationEmailDelivery.findOne();
  assert.equal(job.status, 'Sent'); assert.equal(job.attempts, 1); assert.ok(job.sentAt);
});
test('118 ignores untagged, unfinished, inactive, normal, recovered and one-semester cases', async () => {
  for (const patch of [{ probationAssessmentTerm: null }, { probationAssessmentTerm: term._id }, { isActive: false },
    { role: 'Normal Student' }, { academicStanding: 'Good Academic Standing' }, { consecutiveProbationCount: 1 }]) {
    await User.updateOne({ _id: student._id }, { $set: { role: 'Advising Student', isActive: true, academicStanding: 'Probation',
      consecutiveProbationCount: 2, probationAssessmentTerm: assessment._id, ...patch } });
    await runProbationWarnings(now, async () => assert.fail('Not eligible'));
  }
  assert.equal(await ProbationEmailDelivery.countDocuments(), 0);
});
test('118 retries delivery failures after backoff without claiming success', async () => {
  let attempts = 0;
  const send = async () => { if (++attempts === 1) throw new Error('SMTP unavailable'); };
  await runProbationWarnings(now, send);
  assert.equal((await ProbationEmailDelivery.findOne()).status, 'Pending');
  await runProbationWarnings(new Date(now.getTime() + 60000), send);
  assert.equal(attempts, 1);
  await runProbationWarnings(new Date(now.getTime() + 5 * 60000), send);
  assert.equal(attempts, 2); assert.equal((await ProbationEmailDelivery.findOne()).status, 'Sent');
});
test('118 recovers an expired worker lease and rechecks current eligibility', async () => {
  await ProbationEmailDelivery.create({ student: student._id, assessmentTerm: assessment._id, status: 'Sending', leaseUntil: new Date(now.getTime() - 1) });
  await User.updateOne({ _id: student._id }, { $set: { academicStanding: 'Good Academic Standing' } });
  await runProbationWarnings(now, async () => assert.fail('Student recovered'));
  assert.equal((await ProbationEmailDelivery.findOne()).status, 'Pending');
  await User.updateOne({ _id: student._id }, { $set: { academicStanding: 'Probation' } });
  let sent = 0;
  await runProbationWarnings(new Date(now.getTime() + DAY), async () => sent++);
  assert.equal(sent, 1);
});
test('118 permits a warning for a new assessment without resending the old one', async () => {
  let sent = 0;
  await runProbationWarnings(now, async () => sent++);
  await User.updateOne({ _id: student._id }, { $set: { probationAssessmentTerm: term._id } });
  await AcademicTerm.updateOne({ _id: term._id }, { $set: { termEndDate: now } });
  await runProbationWarnings(now, async () => sent++);
  assert.equal(sent, 2);
});

test('excluded probation recipients are suppressed without sending and may be enabled later', async () => {
  await ProbationEmailDelivery.create({ student: student._id, assessmentTerm: assessment._id, status: 'Pending', nextAttemptAt: now });
  process.env.EMAIL_RECIPIENT_ALLOWLIST = '';
  await runProbationWarnings(now, async () => assert.fail('Suppressed recipients must not send'));
  let job = await ProbationEmailDelivery.findOne();
  assert.equal(job.status, 'Suppressed'); assert.equal(job.sentAt, undefined);
  process.env.EMAIL_RECIPIENT_ALLOWLIST = student.email;
  let sends = 0;
  await runProbationWarnings(now, async () => { sends++; });
  job = await ProbationEmailDelivery.findOne();
  assert.equal(sends, 1); assert.equal(job.status, 'Sent');
});

test('excluded staff still receive login notifications without any reminder email attempt', async () => {
  await createSchedule();
  process.env.EMAIL_RECIPIENT_ALLOWLIST = '';
  await sendDeadlineRemindersOnLogin(advisor, { now, sendEmail: async () => assert.fail('Suppressed email') });
  assert.equal(await Notification.countDocuments({ recipientId: advisor._id }), 1);
});
test('118 requires actual SMTP configuration and checks acceptance and warning wording', async () => {
  delete process.env.SMTP_HOST;
  await assert.rejects(sendProbationWarningEmail(student), /not configured/);
  Object.assign(process.env, { SMTP_HOST: 'smtp.test', SMTP_PORT: '587', SMTP_USER: 'test', SMTP_PASS: 'test', MAIL_FROM: 'advising@guc.edu.eg' });
  let mail, closed = 0;
  mock.method(nodemailer, 'createTransport', options => {
    assert.equal(options.requireTLS, true);
    return { sendMail: async value => { mail = value; return { accepted: [student.email], rejected: [] }; }, close: () => closed++ };
  });
  await sendProbationWarningEmail(student);
  assert.equal(mail.to, student.email); assert.match(mail.text, /two consecutive semesters/);
  assert.match(mail.text, /following semester/); assert.match(mail.text, /may be exposed to termination/); assert.equal(closed, 1);
  mock.restoreAll();
  mock.method(nodemailer, 'createTransport', () => ({ sendMail: async () => ({ accepted: [], rejected: [student.email] }), close() {} }));
  await assert.rejects(sendProbationWarningEmail(student), /not accepted/);
});

test('121 sends deduplicated 7-day and 1-day reminders to assigned advisor and active coordinators', async () => {
  await createSchedule(); await user('OtherAdvisor', 'Advisor'); await user('InactiveCoordinator', 'Coordinator', { isActive: false });
  await Promise.all([runDeadlineReminders(now), runDeadlineReminders(now)]);
  assert.equal(await Notification.countDocuments(), 2);
  const reminder = await Notification.findOne({ recipientId: advisor._id });
  assert.match(reminder.message, /Student \(64-12345\)/); assert.match(reminder.message, /Africa\/Cairo/);
  assert.equal(reminder.actionLink, `/advisor/advising-students/${student._id}`);
  await runDeadlineReminders(new Date(now.getTime() + 6 * DAY));
  assert.equal(await Notification.countDocuments(), 4);
  await runDeadlineReminders(new Date(now.getTime() + 7 * DAY));
  assert.equal(await Notification.countDocuments(), 4);
});
test('121 excludes missing schedules, processed schedules, unassigned or inactive students and inactive advisors', async () => {
  await runDeadlineReminders(now); assert.equal(await Notification.countDocuments(), 0);
  const schedule = await createSchedule({ status: 'Processed' });
  await runDeadlineReminders(now); assert.equal(await Notification.countDocuments(), 0);
  await Schedule.updateOne({ _id: schedule._id }, { $set: { status: 'Draft' } });
  for (const patch of [{ assignedAdvisor: null }, { assignedAdvisor: advisor._id, isActive: false }]) {
    await User.updateOne({ _id: student._id }, { $set: patch });
    await runDeadlineReminders(now); assert.equal(await Notification.countDocuments(), 0);
  }
  await User.updateOne({ _id: student._id }, { $set: { assignedAdvisor: advisor._id, isActive: true } });
  await User.updateOne({ _id: advisor._id }, { $set: { isAdvisingActive: false } });
  await runDeadlineReminders(now); assert.equal(await Notification.countDocuments(), 0);
});
test('121 honors future deadlines, review-ready/reopened states and deadline changes', async () => {
  await createSchedule({ status: 'Ready for Student Review' });
  await runDeadlineReminders(new Date(now.getTime() - 1)); assert.equal(await Notification.countDocuments(), 0);
  await runDeadlineReminders(now); assert.equal(await Notification.countDocuments(), 2);
  await Schedule.updateOne({ student: student._id }, { $set: { status: 'Reopened' } });
  await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: new Date(now.getTime() + 5 * DAY) } });
  await runDeadlineReminders(now); assert.equal(await Notification.countDocuments(), 4);
});

test('121 advisor login combines multiple student reminders into one notification and one email', async () => {
  await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: new Date(now.getTime() + 20 * DAY) } });
  await createSchedule();
  const additionalStudent = await user('AdditionalStudent', 'Advising Student', { assignedAdvisor: advisor._id });
  await createSchedule({ student: additionalStudent._id });
  const other = await user('OtherAdvisor', 'Advisor');
  const otherStudent = await user('OtherStudent', 'Advising Student', { assignedAdvisor: other._id });
  await createSchedule({ student: otherStudent._id });
  const sent = [];
  const options = { now, sendEmail: async (recipient, reminders) => sent.push({ email: recipient.email, reminders }) };
  await runDeadlineReminders(now);
  assert.equal(await Notification.countDocuments(), 0);
  await sendDeadlineRemindersOnLogin(advisor, options);
  await sendDeadlineRemindersOnLogin(advisor, options);
  assert.equal(sent.length, 2);
  assert(sent.every(mail => mail.email === advisor.email && mail.reminders.length === 1));
  assert.match(sent[0].reminders[0].message, /Student \(64-12345\)/);
  assert.match(sent[0].reminders[0].message, /AdditionalStudent/);
  assert.doesNotMatch(sent[0].reminders[0].message, /OtherStudent/);
  assert.equal(sent[0].reminders[0].actionLink, '/advisor/advising-students');
  assert.equal(await Notification.countDocuments({ recipientId: advisor._id, isRead: false }), 2);
  assert.equal(await Notification.countDocuments({ recipientId: other._id }), 0);
  assert.equal(await Notification.countDocuments({ recipientId: coordinator._id }), 0);
});

test('121 coordinator login is recipient-scoped and summarizes all assigned open schedules', async () => {
  await createSchedule();
  const additionalTerm = await createTerm('Another current term', { isCurrent: true });
  await createSchedule({ term: additionalTerm._id });
  const other = await user('OtherCoordinator', 'Coordinator');
  const sent = [];
  await sendDeadlineRemindersOnLogin(coordinator, { now, sendEmail: async (recipient, reminders) => sent.push({ recipient, reminders }) });
  assert.equal(sent.length, 1);
  assert.match(sent[0].reminders[0].message, /1 assigned advising schedule/);
  assert.match(sent[0].reminders[0].message, /Another current term/);
  assert.equal(sent[0].reminders.length, 1);
  assert.equal(sent[0].reminders[0].actionLink, '/coordinator/students?studentType=Advising%20Student');
  assert.equal(await Notification.countDocuments({ recipientId: coordinator._id }), 1);
  assert.equal(await Notification.countDocuments({ recipientId: other._id }), 0);
  assert.equal(await Notification.countDocuments({ recipientId: advisor._id }), 0);
});

test('121 login skips completed schedules, past deadlines, unsupported roles and inactive accounts', async () => {
  await createSchedule({ status: 'Processed' });
  const sendEmail = async () => assert.fail('No eligible reminder');
  await sendDeadlineRemindersOnLogin(advisor, { now, sendEmail });
  await Schedule.updateOne({ student: student._id }, { $set: { status: 'Draft' } });
  for (const recipient of [student, { ...advisor.toObject(), isActive: false }, { ...advisor.toObject(), isAdvisingActive: false }]) {
    await sendDeadlineRemindersOnLogin(recipient, { now, sendEmail });
  }
  await sendDeadlineRemindersOnLogin(advisor, { now: new Date(now.getTime() + 8 * DAY), sendEmail });
  assert.equal(await Notification.countDocuments(), 0);
});

test('121 login keeps in-app reminders when SMTP fails and retries email on the next login', async () => {
  await createSchedule();
  mock.method(console, 'warn', () => {});
  await sendDeadlineRemindersOnLogin(advisor, { now, sendEmail: async () => { throw Error('SMTP unavailable'); } });
  assert.equal(await Notification.countDocuments({ recipientId: advisor._id }), 1);
  let sent = 0;
  await sendDeadlineRemindersOnLogin(advisor, { now, sendEmail: async () => { sent++; } });
  assert.equal(sent, 1);
});

test('121 actual login triggers email and notifications only after successful authentication', async () => {
  await createSchedule();
  const additionalStudent = await user('AdditionalStudent', 'Advising Student', { assignedAdvisor: advisor._id });
  await createSchedule({ student: additionalStudent._id });
  Object.assign(process.env, { SMTP_HOST: 'smtp.test.invalid', SMTP_USER: 'test', SMTP_PASS: 'test', SMTP_PORT: '587', MAIL_FROM: 'test@guc.edu.eg' });
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'isolated-login-reminder-test';
  const sent = [];
  mock.method(nodemailer, 'createTransport', () => ({ sendMail: async mail => { sent.push(mail); return { accepted: [mail.to], rejected: [] }; }, close() {} }));
  const comparison = mock.method(bcrypt, 'compare', async () => true);
  const res = { set() {}, json(body) { assert.ok(body.token); } };
  try {
    await login({ body: { email: advisor.email, password: 'test-only' } }, res);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, advisor.email);
    assert.match(sent[0].text, /Africa\/Cairo/);
    assert.match(sent[0].text, /AdditionalStudent/);
    assert.equal(await Notification.countDocuments({ recipientId: advisor._id }), 1);
    await login({ body: { email: coordinator.email, password: 'test-only' } }, res);
    assert.equal(sent.length, 2);
    assert.equal(sent[1].to, coordinator.email);
    assert.match(sent[1].text, /2 assigned advising schedule/);
    assert.equal(await Notification.countDocuments({ recipientId: coordinator._id }), 1);
    comparison.mock.mockImplementation(async () => false);
    await assert.rejects(login({ body: { email: advisor.email, password: 'wrong' } }, res), { status: 401 });
    assert.equal(sent.length, 2);
  } finally {
    if (originalSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = originalSecret;
  }
});

test('121 email checks SMTP acceptance and closes its transport', async () => {
  Object.assign(process.env, { SMTP_HOST: 'smtp.test.invalid', SMTP_USER: 'test', SMTP_PASS: 'test', SMTP_PORT: '587', MAIL_FROM: 'test@guc.edu.eg' });
  let closed = 0;
  mock.method(nodemailer, 'createTransport', () => ({ sendMail: async () => ({ accepted: [], rejected: [advisor.email] }), close() { closed++; } }));
  await assert.rejects(sendDeadlineReminderEmail(advisor, [{ message: 'An assigned schedule remains open.' }]), /not accepted/);
  assert.equal(closed, 1);
});

test('120 routes all five event contracts only to active coordinators and deduplicates revisions', async () => {
  const other = await user('SecondCoordinator', 'Coordinator'); await user('Inactive', 'Coordinator', { isActive: false });
  for (const type of ['graduationPlan', 'exitExam', 'mandatoryRemoval', 'extraHours', 'financialReversal']) {
    const event = { type, requestId: new mongoose.Types.ObjectId(), studentId: student._id,
      ...(['extraHours', 'financialReversal'].includes(type) ? { actionLink: '/coordinator/students' } : {}) };
    await User.db.transaction(async session => { await notifyCoordinators({ ...event, session }); await notifyCoordinators({ ...event, session }); });
  }
  assert.equal(await Notification.countDocuments(), 10);
  assert.equal(await Notification.countDocuments({ recipientId: coordinator._id }), 5);
  assert.equal(await Notification.countDocuments({ recipientId: other._id }), 5);
  const event = { type: 'graduationPlan', requestId: new mongoose.Types.ObjectId(), studentId: student._id };
  await notifyCoordinators(event); await notifyCoordinators({ ...event, revision: 'resubmitted' });
  assert.equal(await Notification.countDocuments(), 14);
});
test('120 rejects missing review routes for future hooks and rolls back with the owning transaction', async () => {
  const event = { type: 'extraHours', requestId: new mongoose.Types.ObjectId(), studentId: student._id };
  await assert.rejects(notifyCoordinators(event), /review route/);
  await assert.rejects(User.db.transaction(async session => {
    await notifyCoordinators({ ...event, actionLink: '/coordinator/students', session });
    throw new Error('Request aborted');
  }), /Request aborted/);
  assert.equal(await Notification.countDocuments(), 0);
});
test('120 mandatory removal submission writes the request and coordinator notification atomically', async () => {
  // This workflow uses the real clock for its deadline rules.
  const future = new Date(Date.now() + 30 * DAY);
  await AcademicTerm.updateOne({ _id: term._id }, { $set: { termEndDate: future, advisingDeadline: future } });
  const course = await Course.create({ code: 'CSEN101', name: 'Mandatory', major: 'CS', faculty: 'MET',
    creditHours: 4, totalHours: 4, lectureHours: 4, courseType: 'core', offeringSeason: 'Winter' });
  await User.updateOne({ _id: student._id }, { $set: { major: 'CS', currentSemester: 5, failedCourses: [course._id] } });
  const schedule = await createSchedule();
  const body = { courseId: String(course._id), reasonCategory: 'Makeup Eligibility',
    reasonDetails: 'Taking first makeup', makeupAttempt: 'First Makeup', expectedVersion: schedule.version };
  mock.method(Notification, 'updateOne', async () => { throw new Error('Injected notification failure'); });
  await assert.rejects(requestMandatoryRemoval(advisor, String(student._id), body), /Injected notification failure/);
  assert.equal(await MandatoryRemovalRequest.countDocuments(), 0);
  assert.equal((await Schedule.findById(schedule._id)).version, schedule.version);
  mock.restoreAll();
  await requestMandatoryRemoval(advisor, String(student._id), body);
  assert.equal(await MandatoryRemovalRequest.countDocuments(), 1);
  assert.equal(await Notification.countDocuments({ category: 'Mandatory Removal', recipientId: coordinator._id }), 1);
});
