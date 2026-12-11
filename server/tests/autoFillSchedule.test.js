import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import app from '../server.js';
import User from '../models/User.js';
import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import StudentPreference from '../models/StudentPreference.js';
import ActivityLog from '../models/ActivityLog.js';
import { planAutoFill } from '../utils/autoFillSchedule.js';
import { autoFillDraftSchedule } from '../services/autoFillScheduleService.js';
import { getDraftValidation } from '../services/scheduleValidationService.js';
import { assignDraftSlots } from '../services/bachelorProjectService.js';

const id = value => String(value?._id ?? value);
const slot = (key, day, type = 'lecture', extra = {}) => ({ _id: key, componentType: type, major: 'CS', groupNumber: '1',
  day, startTime: '08:15', endTime: '09:45', room: key, remainingCapacity: 2, assignedStudentCount: 0, maxCapacity: 2, ...extra });
function planFixture() {
  return { student: { major: 'CS' }, schedule: { selectedCourses: [{ course: 'a' }, { course: 'b' }], assignedSlots: [] },
    courses: [{ _id: 'a', code: 'A', lectureHours: 2 }, { _id: 'b', code: 'B', lectureHours: 2 }],
    offerings: [{ _id: 'oa', course: 'a', isPublished: true, slots: [slot('a1', 'Monday'), slot('a2', 'Tuesday')] },
      { _id: 'ob', course: 'b', isPublished: true, slots: [slot('b1', 'Monday')] }] };
}
test('planner backtracks rather than greedily blocking another course', () => {
  const result = planAutoFill(planFixture());
  assert.deepEqual(result.slots.map(row => id(row.slotId)).sort(), ['a2', 'b1']);
  assert.deepEqual(result.warnings, [], 'absence of preferences does not display a review warning');
});
test('ranked preferences outweigh lower categories and report unavoidable compromises and notes', () => {
  const ctx = planFixture(); ctx.schedule.selectedCourses.pop();
  ctx.preference = { preferredDays: ['Monday'], avoidedDays: ['Monday'], priorityOrder: ['avoidedDays', 'preferredDays'], optionalNote: 'Need a long lunch.' };
  const result = planAutoFill(ctx);
  assert.equal(result.slots[0].day, 'Tuesday');
  assert.match(result.warnings.join(' '), /preferred days/);
  assert.match(result.warnings.join(' '), /free-text/);
});
test('planner honors preferred/avoided times, groups and days off without treating them as hard rules', () => {
  const ctx = planFixture(); ctx.schedule.selectedCourses.pop();
  ctx.offerings[0].slots.push(slot('a3', 'Wednesday', 'lecture', { startTime: '10:00', endTime: '11:30', groupNumber: '2' }));
  ctx.preference = { preferredTimeRanges: [{ startTime: '10:00', endTime: '12:00' }],
    avoidedTimeRanges: [{ startTime: '08:00', endTime: '09:00' }], preferredGroups: ['2'], desiredDaysOff: ['Monday', 'Tuesday'] };
  assert.equal(id(planAutoFill(ctx).slots[0].slotId), 'a3');
});
test('planner excludes full, inconsistent, wrong-major and unpublished slots', () => {
  for (const patch of [{ remainingCapacity: 0, assignedStudentCount: 2 }, { major: 'DMET' }, { assignedStudentCount: 5 }]) {
    const ctx = planFixture(); ctx.schedule.selectedCourses.pop();
    ctx.offerings[0].slots = [slot('bad', 'Monday', 'lecture', patch)];
    assert.throws(() => planAutoFill(ctx), /not enough eligible/);
  }
  const ctx = planFixture(); ctx.offerings[0].isPublished = false;
  assert.throws(() => planAutoFill(ctx), /not enough eligible/);
});
test('planner chooses all required components and multiple meetings, preserves fixed slots and skips projects', () => {
  const ctx = planFixture(); ctx.schedule.selectedCourses = [{ course: 'a' }, { course: 'project', isBachelorProject: true }];
  ctx.courses[0] = { ...ctx.courses[0], lectureHours: 4, tutorialHours: 2, labHours: 2 };
  const fixed = { ...slot('fixed', 'Friday'), course: 'a', slotId: 'fixed', courseOffering: 'oa' };
  ctx.schedule.assignedSlots = [fixed];
  ctx.offerings[0].slots.push(slot('t1', 'Wednesday', 'tutorial'), slot('l1', 'Thursday', 'lab'));
  const result = planAutoFill(ctx);
  assert.equal(result.slots.length, 3);
  assert.deepEqual(result.slots.map(row => row.componentType).sort(), ['lab', 'lecture', 'tutorial']);
  assert.equal(ctx.schedule.assignedSlots[0], fixed);
});
test('planner handles impossible clashes and a bounded search without pretending it proved impossibility', () => {
  const ctx = planFixture(); ctx.offerings[0].slots.pop();
  assert.throws(() => planAutoFill(ctx), /No complete clash-free/);
  assert.throws(() => planAutoFill(planFixture(), { maxNodes: 1 }), /search limit/);
});

let database, server, base, f;
const secret = process.env.JWT_SECRET;
before(async () => {
  process.env.JWT_SECRET = 'isolated-auto-fill-tests';
  database = await MongoMemoryReplSet.create({ binary: {}, instanceOpts: [{ launchTimeout: 60000 }], replSet: { count: 1 } });
  await mongoose.connect(database.getUri());
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect(); if (database) await database.stop();
  if (secret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = secret;
});
beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map(collection => collection.deleteMany({})));
  const user = (name, role, extra = {}) => User.create({ fullName: name, email: `${name}@${role.includes('Student') ? 'student.' : ''}guc.edu.eg`, password: 'isolated-test', role, ...extra });
  const advisor = await user('advisor', 'Advisor');
  const coordinator = await user('coordinator', 'Coordinator');
  const other = await user('other', 'Advisor');
  const student = await user('student', 'Advising Student', { studentId: '99-12345', major: 'CS', currentSemester: 5, gpa: 2, assignedAdvisor: advisor._id });
  const day = 86400000, now = Date.now();
  const term = await AcademicTerm.create({ name: 'Auto-fill test Winter', academicYear: '2026/2027', season: 'Winter', isCurrent: true,
    termStartDate: new Date(now - day), termEndDate: new Date(now + 90 * day), teachingStartDate: new Date(now),
    teachingEndDate: new Date(now + 80 * day), advisingDeadline: new Date(now + 30 * day), normalStudentSwapDeadline: new Date(now + 30 * day) });
  const course = await Course.create({ code: 'CSEN 501', name: 'Data Base I', creditHours: 6, totalHours: 6, lectureHours: 2,
    tutorialHours: 2, courseType: 'core', offeringSeason: 'Winter', recommendedSemester: 5 });
  const slots = [slot(new mongoose.Types.ObjectId(), 'Monday'), slot(new mongoose.Types.ObjectId(), 'Tuesday'),
    slot(new mongoose.Types.ObjectId(), 'Wednesday', 'tutorial')].map(row => ({ ...row, room: String(row._id) }));
  const offering = await CourseOffering.create({ course: course._id, term: term._id, season: term.season, academicYear: term.academicYear,
    isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 5 }], slots });
  const schedule = await Schedule.create({ student: student._id, term: term._id, scheduleType: 'Advising', status: 'Draft', allowedCreditHours: 28,
    selectedCourses: [{ course: course._id, courseCode: course.code, courseName: course.name, creditHours: 6 }], totalRegisteredHours: 6 });
  await StudentPreference.create({ student: student._id, term: term._id, preferredDays: ['Tuesday'], priorityOrder: ['preferredDays'] });
  f = { advisor, coordinator, other, student, term, course, offering, schedule };
});
const fill = (actor = f.advisor, version = 1) => autoFillDraftSchedule(actor.toObject(), id(f.student), { expectedVersion: version });
async function snapshot() {
  return JSON.stringify({ schedule: await Schedule.findById(f.schedule._id).lean(), offering: await CourseOffering.findById(f.offering._id).lean(), logs: await ActivityLog.find().lean() });
}
test('Advisor and Coordinator auto-fill a Draft with safe reservations, unchanged courses and lifecycle, audit and normal validation', async () => {
  for (const actor of [f.advisor, f.coordinator]) {
    if (actor === f.coordinator) {
      await Schedule.updateOne({ _id: f.schedule._id }, { $set: { assignedSlots: [], version: 1 } });
      await CourseOffering.updateOne({ _id: f.offering._id }, { $set: { slots: f.offering.slots } });
    }
    const result = await fill(actor);
    assert.equal(result.autoFill.assignedMeetings, 2);
    assert.equal(result.schedule.status, 'Draft'); assert.equal(result.schedule.version, 2);
    assert.equal(result.schedule.selectedCourses.length, 1); assert.equal(result.schedule.totalRegisteredHours, 6);
    assert.equal(result.schedule.assignedSlots.find(row => row.componentType === 'lecture').day, 'Tuesday');
    const checked = await getDraftValidation(actor.toObject(), id(f.student));
    assert.equal(checked.valid, true, JSON.stringify(checked.issues));
    const live = await CourseOffering.findById(f.offering._id).lean();
    assert.deepEqual(live.slots.map(row => row.remainingCapacity), [2, 1, 1]);
    const before = await snapshot();
    assert.equal((await fill(actor, 2)).autoFill.assignedMeetings, 0);
    assert.equal(await snapshot(), before, 'repeat does not double-reserve or create another audit');
  }
  assert.equal(await ActivityLog.countDocuments({ 'metadata.feature': 'Auto-fill Schedule' }), 2);
});
test('API preserves shared draft editing permissions and rejects unauthenticated, student and removed staff accounts', async () => {
  const path = `/bachelor-project/students/${id(f.student)}/draft/auto-fill`;
  for (const [actor, status] of [[null, 401], [f.student, 403]]) {
    const token = actor && jwt.sign({ id: id(actor) }, process.env.JWT_SECRET);
    const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ expectedVersion: 1 }) });
    assert.equal(res.status, status, await res.text());
  }
  const allowed = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json',
    Authorization: `Bearer ${jwt.sign({ sub: id(f.advisor) }, process.env.JWT_SECRET)}` }, body: JSON.stringify({ expectedVersion: 1 }) });
  assert.equal(allowed.status, 200, await allowed.text());
  const otherResult = await fill(f.other, 2);
  assert.equal(otherResult.autoFill.assignedMeetings, 0);
  assert.equal(otherResult.permissions.canManageSchedule, false, 'shared draft editing does not grant processing rights');
  await User.updateOne({ _id: f.advisor._id }, { $set: { isAdvisingActive: false } });
  await assert.rejects(() => autoFillDraftSchedule({ ...f.advisor.toObject(), isAdvisingActive: false }, id(f.student), { expectedVersion: 1 }), /not available/);
});
test('rejects every non-Draft status, stale versions, deadline expiry, inactive students and invalid payloads without mutations', async () => {
  for (const status of ['Reopened', 'Ready for Student Review', 'Processed']) {
    await Schedule.updateOne({ _id: f.schedule._id }, { $set: { status } });
    const before = await snapshot(); await assert.rejects(() => fill(), /Draft|editable/); assert.equal(await snapshot(), before);
  }
  await Schedule.updateOne({ _id: f.schedule._id }, { $set: { status: 'Draft' } });
  await assert.rejects(() => fill(f.advisor, 9), /draft changed/);
});
test('invalid inputs, inactive students and expired deadlines cannot allocate seats', async () => {
  const before = await snapshot();
  await assert.rejects(() => autoFillDraftSchedule(f.advisor.toObject(), id(f.student), { expectedVersion: 1, status: 'Draft' }), /./);
  await assert.rejects(() => autoFillDraftSchedule(f.advisor.toObject(), id(f.student), {}), /version/);
  assert.equal(await snapshot(), before);
  await User.updateOne({ _id: f.student._id }, { $set: { isActive: false } });
  await assert.rejects(() => fill(), /inactive/);
  await User.updateOne({ _id: f.student._id }, { $set: { isActive: true } });
  await AcademicTerm.updateOne({ _id: f.term._id }, { $set: { advisingDeadline: new Date(Date.now() - 1000) } });
  await assert.rejects(() => fill(), /deadline|closed/i);
  assert.equal(await snapshot(), before);
});
test('an Advising Student with no submitted preferences can still have their Draft auto-filled', async () => {
  await StudentPreference.deleteMany({ student: f.student._id });
  const result = await fill();
  assert.equal(result.autoFill.assignedMeetings, 2);
  assert.deepEqual(result.autoFill.warnings, []);
  assert.equal((await getDraftValidation(f.advisor.toObject(), id(f.student))).valid, true);
});
test('impossible assignment leaves all slots, reservations and audit unchanged', async () => {
  await CourseOffering.updateOne({ _id: f.offering._id }, { $set: { 'slots.2.remainingCapacity': 0, 'slots.2.assignedStudentCount': 2 } });
  const before = await snapshot(); await assert.rejects(() => fill(), /not enough eligible/); assert.equal(await snapshot(), before);
});
test('auto-fill keeps manual assignments and does not reserve their seats again', async () => {
  await assignDraftSlots(f.advisor.toObject(), id(f.student), { courseId: id(f.course), slotIds: [id(f.offering.slots[0])], expectedVersion: 1 });
  const previous = await Schedule.findById(f.schedule._id).lean();
  const result = await fill(f.advisor, 2);
  assert.equal(result.autoFill.assignedMeetings, 1);
  assert.equal(result.schedule.assignedSlots.find(row => row.componentType === 'lecture').day, 'Monday');
  const after = await Schedule.findById(f.schedule._id).lean();
  assert.deepEqual(after.assignedSlots[0], previous.assignedSlots[0]);
  assert.deepEqual((await CourseOffering.findById(f.offering._id)).slots.map(row => row.remainingCapacity), [1, 2, 1]);
});
test('invalid meeting details cannot bypass validation', async () => {
  await CourseOffering.updateOne({ _id: f.offering._id }, { $set: { 'slots.2.room': '' } });
  const before = await snapshot();
  await assert.rejects(() => fill(), /not enough eligible/);
  assert.equal(await snapshot(), before);
});
test('failure after reservations rolls back every seat, schedule update and audit', async () => {
  const before = await snapshot();
  const failure = mock.method(ActivityLog, 'create', async () => { throw new Error('Isolated audit failure'); });
  try { await assert.rejects(() => fill(), /Isolated audit failure/); }
  finally { failure.mock.restore(); }
  assert.equal(await snapshot(), before);
});
test('concurrent auto-fill attempts reserve each seat only once', async () => {
  const results = await Promise.allSettled([fill(), fill(f.coordinator)]);
  assert.equal(results.filter(row => row.status === 'fulfilled').length, 1);
  assert.equal((await Schedule.findById(f.schedule._id)).assignedSlots.length, 2);
  assert.equal(await ActivityLog.countDocuments(), 1);
  assert.equal((await CourseOffering.findById(f.offering._id)).slots.reduce((sum, row) => sum + row.assignedStudentCount, 0), 2);
});
