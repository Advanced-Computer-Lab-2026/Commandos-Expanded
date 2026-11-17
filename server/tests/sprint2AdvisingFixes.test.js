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
import MandatoryRemovalRequest from '../models/MandatoryRemovalRequest.js';
import { CORE_CURRICULUM, UNIVERSAL_OFFERING_CODES } from '../utils/offeringValidation.js';
import { assessGraduationWithinYear } from '../services/extraHoursEligibilityService.js';
import { seedSlotChange } from './helpers/slotChangeApp.js';
import { getDraftValidation } from '../services/scheduleValidationService.js';
import { requiredSlotCount } from '../utils/courseSlotRequirements.js';
import { markReadyForReview, processSchedule } from '../services/scheduleLifecycleService.js';
import { removeDraftCourse, addDraftCourses, assignDraftSlots } from '../services/bachelorProjectService.js';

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
for (const component of ['lecture', 'tutorial', 'lab']) {
  test(`Curriculum meeting counts support two ${component} slots, reject a third and validate exact counts`, async () => {
    await Course.updateOne({ _id: course._id }, { $set: { lectureHours: 0, tutorialHours: 0, labHours: 0, [component + 'Hours']: 4, creditHours: 4, totalHours: 4 } });
    offering.slots = ['Sunday', 'Monday', 'Tuesday'].map(day => ({ componentType: component, major: 'CS', groupNumber: '1', ...(component !== 'lecture' ? { tutorialNumber: '1' } : {}), day, startTime: '08:15', endTime: '09:45', room: 'Test ' + day, maxCapacity: 5, assignedStudentCount: 0, remainingCapacity: 5 }));
    await offering.save();
    await Schedule.updateOne({ _id: schedule._id }, { $set: { selectedCourses: [{ course: course._id, courseCode: course.code, courseName: course.name, creditHours: 4 }], totalRegisteredHours: 4 } });
    let ctx = await getDraftValidation(advisor, id(student));
    assert(ctx.issues.some(i => i.code === 'MISSING_REQUIRED_SLOT'));
    const first = await assignDraftSlots(advisor, id(student), { courseId: id(course), slotIds: [id(offering.slots[0])], expectedVersion: 1 });
    ctx = await getDraftValidation(advisor, id(student));
    assert(ctx.issues.some(i => i.code === 'MISSING_REQUIRED_SLOT'));
    const second = await assignDraftSlots(advisor, id(student), { courseId: id(course), slotIds: [id(offering.slots[1])], expectedVersion: first.schedule.version });
    assert.equal(second.schedule.assignedSlots.length, 2);
    assert.equal((await getDraftValidation(advisor, id(student))).valid, true);
    await assert.rejects(assignDraftSlots(advisor, id(student), { courseId: id(course), slotIds: [id(offering.slots[2])], expectedVersion: second.schedule.version }), /requires 2/);
    assert.equal((await CourseOffering.findById(offering._id)).slots[2].remainingCapacity, 5);
    // Even a legacy record with excess meetings must fail final validation.
    const saved = await Schedule.findById(schedule._id);
    saved.assignedSlots.push({ ...saved.assignedSlots[0].toObject(), _id: new mongoose.Types.ObjectId(), slotId: offering.slots[2]._id, day: 'Tuesday' });
    await saved.save();
    assert((await getDraftValidation(advisor, id(student))).issues.some(i => i.code === 'EXCESS_COMPONENT_SLOTS'));
  });
}
test('Curriculum meeting counts round partial blocks up and reject duplicate batches atomically', async () => {
  assert.equal(requiredSlotCount({ lectureHours: 3 }, 'lecture'), 2);
  assert.equal(requiredSlotCount({ lectureHours: 2 }, 'lecture'), 1);
  assert.equal(requiredSlotCount({ lectureHours: 0 }, 'lecture'), 0);
  const slot = id(new mongoose.Types.ObjectId());
  await assert.rejects(assignDraftSlots(advisor, id(student), { courseId: id(course), slotIds: [slot, slot], expectedVersion: 1 }), /same slot/);
  assert.equal((await Schedule.findById(schedule._id)).assignedSlots.length, 0);
});
test('Curriculum meeting counts enforce batch limits atomically and forbid zero-hour components', async () => {
  await Course.updateOne({ _id: course._id }, { $set: { lectureHours: 4, tutorialHours: 0, labHours: 0 } });
  offering.slots = ['Sunday', 'Monday', 'Tuesday'].map(day => ({ componentType: 'lecture', major: 'CS', groupNumber: '1', day, startTime: '08:15', endTime: '09:45', room: day, maxCapacity: 5, assignedStudentCount: 0, remainingCapacity: 5 }));
  offering.slots.push({ componentType: 'tutorial', major: 'CS', groupNumber: '1', tutorialNumber: '1', day: 'Wednesday', startTime: '08:15', endTime: '09:45', room: 'Wednesday', maxCapacity: 5, assignedStudentCount: 0, remainingCapacity: 5 });
  await offering.save();
  await Schedule.updateOne({ _id: schedule._id }, { $set: { selectedCourses: [{ course: course._id, courseCode: course.code, creditHours: 4 }] } });
  const assign = indexes => assignDraftSlots(advisor, id(student), { courseId: id(course), slotIds: indexes.map(i => id(offering.slots[i])), expectedVersion: 1 });
  await assert.rejects(assign([0, 1, 2]), /requires 2/);
  await assert.rejects(assign([3]), /requires 0/);
  assert((await CourseOffering.findById(offering._id)).slots.every(s => s.remainingCapacity === 5));
  assert.equal((await assign([0, 1])).schedule.assignedSlots.length, 2);
});
test('Schedule ownership preserves other-advisor reads but denies every editing endpoint', async () => {
  const root = `/api/bachelor-project/students/${id(student)}`;
  const lifecycle = `/api/schedule-lifecycle/students/${id(student)}/draft`;
  const validation = `/api/schedule-validation/students/${id(student)}/draft`;
  const slotId = id(new mongoose.Types.ObjectId());
  for (const path of [root, `${root}/draft/courses`, lifecycle, validation]) {
    const response = await http(otherAdvisor, path);
    assert.equal(response.status, 200, path);
    assert.equal(response.body.permissions.canManageSchedule, false, path);
  }
  const before = await Schedule.findById(schedule._id).lean();
  const mutations = [
    [root + '/draft', 'POST', {}],
    [root + '/season', 'PUT', { season: 'Winter', expectedVersion: 0 }],
    [root + '/draft/project', 'POST', { expectedVersion: 1 }],
    [root + '/draft/project', 'DELETE', { expectedVersion: 1 }],
    [root + '/draft/courses', 'POST', { expectedVersion: 1, phase: 'mandatory', courseIds: [id(course)] }],
    [root + '/draft/courses/' + id(course), 'DELETE', { expectedVersion: 1 }],
    [root + '/draft/slots', 'POST', { expectedVersion: 1, courseId: id(course), slotIds: [slotId] }],
    [root + '/draft/slots/' + slotId, 'PUT', { expectedVersion: 1, newSlotId: slotId }],
    [root + '/draft/slots/' + slotId, 'DELETE', { expectedVersion: 1 }],
    [root + '/draft/removal-requests', 'POST', { expectedVersion: 1, courseId: id(course), reasonCategory: 'Makeup Eligibility', makeupAttempt: 'First Makeup', reasonDetails: 'Test' }],
    [lifecycle, 'PUT', { expectedVersion: 1 }],
    [lifecycle, 'PUT', { action: 'process', expectedVersion: 1 }],
    [lifecycle, 'PUT', { action: 'reopen', expectedVersion: 1, reason: 'Test ownership' }],
    [validation + '/validate', 'POST', { expectedVersion: 1 }],
    [validation + '/ready-for-review', 'POST', { expectedVersion: 1 }],
  ];
  for (const [path, method, body] of mutations) assert.equal((await http(otherAdvisor, path, method, body)).status, 403, method + ' ' + path);
  assert.deepEqual(await Schedule.findById(schedule._id).lean(), before);
  assert.equal(await mongoose.connection.collection('activitylogs').countDocuments(), 0);
});
test('Schedule ownership follows reassignment, protects unassigned students and permits coordinators', async () => {
  const root = `/api/bachelor-project/students/${id(student)}`;
  assert.equal((await http(advisor, root)).body.permissions.canManageSchedule, true);
  await User.updateOne({ _id: student._id }, { $set: { assignedAdvisor: otherAdvisor._id } });
  assert.equal((await http(advisor, root + '/draft', 'POST', {})).status, 403);
  assert.equal((await http(otherAdvisor, root + '/draft', 'POST', {})).status, 200);
  await User.updateOne({ _id: student._id }, { $set: { assignedAdvisor: null } });
  assert.equal((await http(advisor, root + '/draft', 'POST', {})).status, 403);
  assert.equal((await http(otherAdvisor, root + '/draft', 'POST', {})).status, 403);
  assert.equal((await http(coordinator, root + '/season', 'PUT', { season: 'Winter', expectedVersion: 0 })).status, 409); // Eligibility still applies.
  assert.equal((await http(coordinator, root + '/draft', 'POST', {})).status, 200);
});
async function deselectionFixture(status) {
  const optional = await Course.create({ code: 'OPTION201', name: 'Optional test course', creditHours: 2, totalHours: 2, lectureHours: 2, courseType: 'core', offeringSeason: 'Both', faculty: 'MET', major: 'CS', recommendedSemester: 3 });
  const meeting = day => ({ componentType: 'lecture', major: 'CS', groupNumber: '1', day,
    startTime: '08:15', endTime: '09:45', room: day, maxCapacity: 5, assignedStudentCount: 1, remainingCapacity: 4 });
  offering.slots = [meeting('Sunday'), meeting('Tuesday')]; await offering.save();
  const optionalOffering = await CourseOffering.create({ course: optional._id, term: term._id, academicYear: term.academicYear, season: term.season, isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 5 }], slots: [meeting('Monday')] });
  await User.updateOne({ _id: student._id }, { $set: { failedCourses: [course._id], academicResults: [{ course: course._id, courseCode: course.code, grade: 'F', outcome: 'Failed', creditHours: 3, academicYear: '2025/2026', season: 'Winter' }] } });
  const snapshot = (c, o, s = o.slots[0]) => ({ course: c._id, courseOffering: o._id, slotId: s._id, componentType: s.componentType, major: s.major, groupNumber: s.groupNumber, day: s.day, startTime: s.startTime, endTime: s.endTime, room: s.room, capacityReserved: true });
  await Schedule.updateOne({ _id: schedule._id }, { $set: { status, selectedCourses: [
    { course: course._id, courseCode: course.code, courseName: course.name, creditHours: 3, isMandatory: true },
    { course: optional._id, courseCode: optional.code, courseName: optional.name, creditHours: 2, isMandatory: false },
  ], assignedSlots: [...offering.slots.map(s => snapshot(course, offering, s)), snapshot(optional, optionalOffering)], totalRegisteredHours: 5, remainingCreditHours: 25 } });
  return { optional, optionalOffering };
}
for (const status of ['Draft', 'Reopened']) for (const mandatory of [true, false]) {
  test(`Course deselection in ${status} releases only the ${mandatory ? 'mandatory' : 'optional'} course seats and recalculates hours`, async () => {
    const { optional, optionalOffering } = await deselectionFixture(status);
    const target = mandatory ? course : optional, releasedOffering = mandatory ? offering : optionalOffering;
    const kept = mandatory ? optional : course, untouchedOffering = mandatory ? optionalOffering : offering;
    const result = await removeDraftCourse(advisor, id(student), id(target), { expectedVersion: 1 });
    const saved = await Schedule.findById(schedule._id).lean();
    assert.equal(saved.status, status);
    assert.deepEqual(saved.selectedCourses.map(r => id(r.course)), [id(kept)]);
    assert.deepEqual([...new Set(saved.assignedSlots.map(r => id(r.course)))], [id(kept)]);
    assert.equal(saved.totalRegisteredHours, mandatory ? 2 : 3);
    assert.equal(saved.remainingCreditHours, mandatory ? 28 : 27);
    assert.equal((await CourseOffering.findById(releasedOffering._id)).slots[0].assignedStudentCount, 0);
    assert.equal((await CourseOffering.findById(releasedOffering._id)).slots[0].remainingCapacity, 5);
    assert.equal((await CourseOffering.findById(untouchedOffering._id)).slots[0].assignedStudentCount, 1);
    assert.deepEqual((await User.findById(student._id)).failedCourses.map(id), [id(course)]);
    if (mandatory) {
      assert.equal(result.courseSelection.mandatoryItems.find(r => r.id === id(course)).selected, false);
      assert.equal(result.courseSelection.canSelectOther, false);
      assert(saved.validationIssues.some(message => message.includes('mandatory course')));
      for (const transition of [markReadyForReview, processSchedule]) await assert.rejects(
        transition(coordinator, id(student), { expectedVersion: saved.version }), error => error.statusCode === 409 || error.status === 409);
      const restored = await addDraftCourses(advisor, id(student), { expectedVersion: saved.version, phase: 'mandatory', courseIds: [id(course)] });
      assert(!(await Schedule.findById(schedule._id)).validationIssues.some(message => message.includes('Register mandatory course')));
      const assigned = await assignDraftSlots(advisor, id(student), { expectedVersion: restored.schedule.version, courseId: id(course), slotIds: offering.slots.map(id) });
      assert.equal(assigned.schedule.selectedCourses.length, 2);
      await markReadyForReview(coordinator, id(student), { expectedVersion: assigned.schedule.version });
    }
  });
}
test('Course deselection remains blocked until mandatory removal is approved', async () => {
  await deselectionFixture('Draft');
  await removeDraftCourse(advisor, id(student), id(course), { expectedVersion: 1 });
  const request = await MandatoryRemovalRequest.create({ student: student._id, advisor: advisor._id, course: course._id,
    term: term._id, reasonCategory: 'Makeup Eligibility', reasonDetails: 'First makeup is available.', status: 'Pending' });
  await assert.rejects(markReadyForReview(coordinator, id(student), { expectedVersion: 2 }));
  request.status = 'Approved'; request.coordinatorResponseNote = 'Mandatory exclusion approved.'; await request.save();
  await markReadyForReview(coordinator, id(student), { expectedVersion: 2 });
  assert.equal((await Schedule.findById(schedule._id)).status, 'Ready for Student Review');
});
test('Course deselection rejects stale, review-ready and processed updates without releasing seats', async () => {
  await deselectionFixture('Draft');
  await assert.rejects(removeDraftCourse(advisor, id(student), id(course), { expectedVersion: 2 }));
  for (const status of ['Ready for Student Review', 'Processed']) {
    await Schedule.updateOne({ _id: schedule._id }, { $set: { status } });
    await assert.rejects(removeDraftCourse(coordinator, id(student), id(course), { expectedVersion: 1 }));
  }
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.length, 2);
  assert.equal((await CourseOffering.findById(offering._id)).slots[0].assignedStudentCount, 1);
});
for (const staffRole of ['Advisor', 'Coordinator']) {
  test(`Bachelor project removal by ${staffRole} preserves taught courses and rejects stale updates`, async () => {
    await Schedule.updateOne({ _id: schedule._id }, { $set: {
      selectedCourses: [
        { course: course._id, courseCode: course.code, courseName: course.name, creditHours: course.creditHours },
        { courseCode: 'BACHELOR-PROJECT', courseName: 'Bachelor Project', creditHours: 0, isBachelorProject: true, bachelorSeason: 'Winter' },
      ], totalRegisteredHours: course.creditHours,
    } });
    const actor = staffRole === 'Advisor' ? advisor : coordinator;
    const endpoint = `/api/bachelor-project/students/${id(student)}/draft/project`;
    const before = await Schedule.findById(schedule._id).lean();
    assert.equal((await http(actor, endpoint, 'DELETE', { expectedVersion: before.version + 1 })).status, 409);
    assert.equal((await Schedule.findById(schedule._id)).selectedCourses.length, 2);
    assert.equal((await http(actor, endpoint, 'DELETE', { expectedVersion: before.version })).status, 200);
    const after = await Schedule.findById(schedule._id).lean();
    assert.equal(after.selectedCourses.length, 1);
    assert.equal(id(after.selectedCourses[0].course), id(course));
    assert.equal(after.totalRegisteredHours, before.totalRegisteredHours);
    assert.deepEqual(after.assignedSlots, before.assignedSlots);
    assert.equal(after.version, before.version + 1);
    assert.equal((await http(actor, endpoint, 'DELETE', { expectedVersion: after.version })).status, 404);
  });
}
test('Bachelor project removal preserves the season and allows registration again', async () => {
  await User.updateOne({ _id: student._id }, { $set: { completedCourses: completions() } });
  const root = `/api/bachelor-project/students/${id(student)}`;
  assert.equal((await http(advisor, `${root}/season`, 'PUT', { season: 'Winter', expectedVersion: 0 })).status, 200);
  const added = await http(advisor, `${root}/draft/project`, 'POST', { expectedVersion: 1 });
  assert.equal(added.status, 200);
  const removed = await http(coordinator, `${root}/draft/project`, 'DELETE', { expectedVersion: added.body.schedule.version });
  assert.equal(removed.status, 200);
  assert.equal(removed.body.selection.season, 'Winter');
  assert.equal(removed.body.schedule.selectedCourses.some(row => row.isBachelorProject), false);
  const restored = await http(advisor, `${root}/draft/project`, 'POST', { expectedVersion: removed.body.schedule.version });
  assert.equal(restored.status, 200);
  assert.equal(restored.body.schedule.selectedCourses.filter(row => row.isBachelorProject).length, 1);
});
test('Bachelor project removal cannot alter review-ready or processed schedules', async () => {
  for (const status of ['Ready for Student Review', 'Processed']) {
    await Schedule.updateOne({ _id: schedule._id }, { $set: { status, selectedCourses: [
      { courseCode: 'BACHELOR-PROJECT', courseName: 'Bachelor Project', creditHours: 0, isBachelorProject: true, bachelorSeason: 'Winter' },
    ] } });
    assert.equal((await http(coordinator, `/api/bachelor-project/students/${id(student)}/draft/project`, 'DELETE', { expectedVersion: 1 })).status, 409);
    assert.equal((await Schedule.findById(schedule._id)).selectedCourses.length, 1);
  }
});
const academicResult = (code, outcome = 'Failed') => ({ courseCode: code, grade: outcome === 'Passed' ? 'P' : 'F', outcome, creditHours: 3, academicYear: '2025/2026', season: 'Winter' });
async function setScheduledHours(hours) {
  await Schedule.updateOne({ _id: schedule._id }, { $set: { selectedCourses: [{ course: new mongoose.Types.ObjectId(), courseCode: 'BASE800', courseName: 'Existing courses', creditHours: hours }], totalRegisteredHours: hours } });
}
async function lateSemester() {
  await User.updateOne({ _id: student._id }, { $set: { currentSemester: 8 } });
  await CourseOffering.updateOne({ _id: offering._id }, { $set: { eligibleMajorGroups: [{ major: 'CS', semester: 8 }] } });
}

const rawExtraRequest = () => http(advisor, '/api/extra-hours/requests', 'POST', {
  studentId: id(student), termId: id(term), courses: [{ courseId: id(course) }],
});

for (const hours of [2, 3, 4, 6]) test(`83 non-graduating student: ${hours} additional course hours ${hours <= 3 ? 'accepted' : 'rejected'}`, async () => {
  await User.updateOne({ _id: student._id }, { $set: { currentSemester: 7 } });
  await Course.updateOne({ _id: course._id }, { $set: { creditHours: hours } });
  await Schedule.deleteMany({ student: student._id });
  const body = { studentId: id(student), termId: id(term), courses: [{ courseId: id(course) }] };
  const preview = await http(advisor, '/api/extra-hours/requests/preview', 'POST', body);
  assert.equal(preview.status, 200);
  assert.equal(preview.body.eligible, hours <= 3, JSON.stringify(preview.body));
  assert.equal(preview.body.quote.plannedOrdinaryHours, 28);
  assert.equal(preview.body.quote.extraHours, hours);
  assert.equal(preview.body.quote.plannedSemesterLoad, 28 + hours);
  const created = await rawExtraRequest();
  assert.equal(created.status, hours <= 3 ? 201 : 400, JSON.stringify(created.body));
  if (hours <= 3) {
    assert.equal(created.body.totalCost, hours * 800);
    assert.equal(created.body.requestedCourses[0].extraCreditHours, hours);
    assert.equal((await decide(created.body)).status, 200);
    const summary = (await overview()).body;
    assert.equal(summary.standardAllowance, 28);
    assert.equal(summary.plannedOrdinaryHours, 28);
    const profile = await http(student, '/api/profile/me');
    assert.equal(profile.body.data.plannedOrdinaryHours, 28);
    const detail = await http(coordinator, `/api/student-details/${id(student)}`);
    assert.equal(detail.body.student.plannedOrdinaryHours, 28);
  } else {
    assert.equal(await ExtraHoursRequest.countDocuments(), 0);
    assert.equal(await Notification.countDocuments(), 0);
  }
});

test('83 two- and three-hour courses together exceed the non-graduating increase', async () => {
  await Course.updateOne({ _id: course._id }, { $set: { creditHours: 2 } });
  const another = await Course.create({ code: 'OTHER501', name: 'Other', creditHours: 3, totalHours: 3, courseType: 'core', offeringSeason: 'Winter' });
  await CourseOffering.create({ course: another._id, term: term._id, academicYear: term.academicYear, season: term.season, isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 5 }] });
  const response = await submit([{ courseId: id(course) }, { courseId: id(another) }]);
  assert.equal(response.status, 400);
});

test('83 a custom planned load cannot bypass the assumed standard allowance', async () => {
  await Course.updateOne({ _id: course._id }, { $set: { creditHours: 6 } });
  const body = { studentId: id(student), termId: id(term), courses: [{ courseId: id(course) }], plannedSemesterLoad: 31 };
  for (const path of ['/api/extra-hours/requests/preview', '/api/extra-hours/requests']) {
    const response = await http(advisor, path, 'POST', body);
    assert.equal(response.status, 400);
    assert.match(response.body.message, /standard allowance is assumed/);
  }
});

test('83 selection preview reports a short error and recovery without creating requests or notifications', async () => {
  await User.updateOne({ _id: student._id }, { $set: { currentSemester: 7 } });
  const body = { studentId: id(student), termId: id(term), courses: [{ courseId: id(course) }] };
  const preview = () => http(advisor, '/api/extra-hours/requests/preview', 'POST', body);
  const emptyDraft = await preview();
  assert.equal(emptyDraft.status, 200);
  assert.equal(emptyDraft.body.eligible, true);
  await setScheduledHours(28);
  await Course.updateOne({ _id: course._id }, { $set: { creditHours: 5 } });
  assert.equal((await preview()).body.message, 'Choose fewer courses. Only 3 extra hours are available.');
  assert.equal((await rawExtraRequest()).body.message, 'Choose fewer courses. Only 3 extra hours are available.');
  await Course.updateOne({ _id: course._id }, { $set: { creditHours: 3 } });
  assert.equal((await preview()).body.eligible, true);
  assert.equal(await ExtraHoursRequest.countDocuments(), 0);
  assert.equal(await Notification.countDocuments(), 0);
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.length, 1);
});

test('83 selection preview enforces advisor ownership, role and valid input', async () => {
  const body = { studentId: id(student), termId: id(term), courses: [{ courseId: id(course) }] };
  for (const actor of [student, coordinator, otherAdvisor]) {
    assert.equal((await http(actor, '/api/extra-hours/requests/preview', 'POST', body)).status, 403);
  }
  assert.equal((await http(advisor, '/api/extra-hours/requests/preview', 'POST', { ...body, courses: [] })).status, 400);
  assert.equal(await ExtraHoursRequest.countDocuments(), 0);
});
for (const normalHours of [0, 27]) test(`83 rejects five extra hours regardless of the existing schedule (${normalHours}/28)`, async () => {
  await User.updateOne({ _id: student._id }, { $set: { currentSemester: 7 } });
  await setScheduledHours(normalHours);
  await Course.updateOne({ _id: course._id }, { $set: { creditHours: 5 } });
  const response = await rawExtraRequest();
  assert.equal(response.status, 400, JSON.stringify(response.body));
  assert.ok(response.body.details.eligibility.checks.some(row => row.key === 'hoursLimit' && !row.passed));
  assert.equal(await ExtraHoursRequest.countDocuments(), 0);
  assert.equal(await Notification.countDocuments(), 0);
});

test('83 semester seven permits three additional hours, rejects five, and counts other active requests', async () => {
  await User.updateOne({ _id: student._id }, { $set: { currentSemester: 7 } });
  await setScheduledHours(28);
  await Course.updateOne({ _id: course._id }, { $set: { creditHours: 5 } });
  assert.equal((await rawExtraRequest()).status, 400);
  await Course.updateOne({ _id: course._id }, { $set: { creditHours: 3 } });
  const created = await rawExtraRequest();
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.eligibilitySnapshot.maxAllowed, 31);
  const another = await Course.create({ code: 'EXTRA702', name: 'Another extra', creditHours: 1, totalHours: 1, courseType: 'core', offeringSeason: 'Winter' });
  await CourseOffering.create({ course: another._id, term: term._id, academicYear: term.academicYear, season: term.season, isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 7 }] });
  const next = await http(advisor, '/api/extra-hours/requests', 'POST', { studentId: id(student), termId: id(term), courses: [{ courseId: id(another) }] });
  assert.equal(next.status, 400);
});

test('83 already activated requests still consume the extra-hour allowance without a saved schedule', async () => {
  await Schedule.deleteMany({ student: student._id });
  const request = await rawExtraRequest();
  assert.equal(request.status, 201);
  await ExtraHoursRequest.updateOne({ _id: request.body._id }, { $set: {
    coordinatorDecision: 'Approved', settlementStatus: 'Paid', isHoursActivated: true,
  } });
  const another = await Course.create({ code: 'EXTRA501', name: 'Additional course', creditHours: 1, totalHours: 1, courseType: 'core', offeringSeason: 'Winter' });
  await CourseOffering.create({ course: another._id, term: term._id, academicYear: term.academicYear, season: term.season, isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 5 }] });
  const response = await http(advisor, '/api/extra-hours/requests', 'POST', { studentId: id(student), termId: id(term), courses: [{ courseId: id(another) }] });
  assert.equal(response.status, 400);
  assert.equal(response.body.details.eligibility.projectedTotalHours, 34);
  assert.equal(response.body.details.eligibility.maxAllowed, 33);
});

test('87 approval does not depend on a saved schedule or its hours', async () => {
  const request = (await rawExtraRequest()).body;
  await Schedule.deleteMany({ student: student._id });
  const response = await decide(request);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal((await ExtraHoursRequest.findById(request._id)).coordinatorDecision, 'Approved');
});

for (const state of ['missing', 'Draft', 'Processed']) test(`83 request and preview are independent of schedule state: ${state}`, async () => {
  if (state === 'missing') await Schedule.deleteMany({ student: student._id });
  else await Schedule.updateOne({ _id: schedule._id }, { $set: { status: state, selectedCourses: [{ course: course._id, courseCode: course.code, creditHours: 40 }] } });
  const path = `/api/extra-hours/available-courses?studentId=${id(student)}&termId=${id(term)}`;
  assert.ok((await http(advisor, path)).body.some(row => row.courseCode === course.code));
  const request = await rawExtraRequest();
  assert.equal(request.status, 201, JSON.stringify(request.body));
  assert.equal(request.body.eligibilitySnapshot.projectedTotalHours, 33);
});

test('83 course picker excludes unmet code/ID prerequisites and permits them after passing', async () => {
  const prerequisite = await Course.create({ code: 'PREREQ301', name: 'Prerequisite', creditHours: 3, totalHours: 3, courseType: 'core', offeringSeason: 'Winter' });
  const path = `/api/extra-hours/available-courses?studentId=${id(student)}&termId=${id(term)}`;
  for (const fields of [{ prerequisites: [prerequisite._id], prerequisiteCodes: [] },
    { prerequisites: [], prerequisiteCodes: [prerequisite.code] }]) {
    await Course.updateOne({ _id: course._id }, { $set: fields });
    await User.updateOne({ _id: student._id }, { $set: { completedCourses: [] } });
    assert.equal((await http(advisor, path)).body.length, 0);
    await User.updateOne({ _id: student._id }, { $set: { completedCourses: [{ course: prerequisite._id, courseCode: prerequisite.code, grade: 'P' }] } });
    assert.equal((await http(advisor, path)).body.length, 1);
  }
  await Course.updateOne({ _id: course._id }, { $set: { faculty: 'Other' } });
  assert.equal((await http(advisor, path)).body.length, 0);
});

test('83 settlement allows a valid approval without filling the standard allowance', async () => {
  const request = (await rawExtraRequest()).body;
  assert.equal((await decide(request)).status, 200);
  const response = await http(student, `/api/financial/me/extra-hours/${request._id}/choice`, 'POST', { choice: 'Defer' });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal((await ExtraHoursRequest.findById(request._id)).isHoursActivated, true);
});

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
  assert.equal(available.body.length, 0); // Already reserved by the submitted request.
});
test('83 fake repeat flag and completed courses cannot be submitted', async () => {
  assert.equal((await submit([{ courseId: id(course), isRepeated: true }])).status, 400);
  await User.updateOne({ _id: student._id }, { $set: { completedCourses: [{ course: course._id, courseCode: course.code, grade: 'P' }] } });
  assert.equal((await submit()).status, 400);
});
test('83 high semester alone does not grant the graduating-student exception', async () => {
  await lateSemester(); await Course.updateOne({ _id: course._id }, { $set: { creditHours: 4 } });
  const response = await submit(); assert.equal(response.status, 400);
  assert.equal(response.body.details.eligibility.graduatingWithinYear, false); assert.equal(response.body.details.eligibility.maxAllowed, 27);
});
test('83 non-graduating allowance plus three is inclusive and 34 remains a hard cap', async () => {
  await lateSemester(); await setScheduledHours(24); assert.equal((await submit()).status, 201);
  await ExtraHoursRequest.deleteMany({}); await Course.updateOne({ _id: course._id }, { $set: { creditHours: 4 } }); assert.equal((await submit()).status, 400);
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
  await Schedule.deleteMany({ student: student._id });
  const response = await submit(); assert.equal(response.status, 201, JSON.stringify(response.body));
  assert.equal(response.body.eligibilitySnapshot.graduatingWithinYear, true); assert.equal(response.body.eligibilitySnapshot.projectedTotalHours, 30);
  assert.equal(response.body.eligibilitySnapshot.maxAllowed, 34);
});

test('83 a one-year graduate can request up to 34 total hours without a schedule', async () => {
  await lateSemester();
  await User.updateOne({ _id: student._id }, { $set: { completedCourses: completions() } });
  await Schedule.deleteMany({ student: student._id });
  await Course.updateOne({ _id: course._id }, { $set: { creditHours: 10 } });
  const allowed = await rawExtraRequest();
  assert.equal(allowed.status, 201, JSON.stringify(allowed.body));
  assert.equal(allowed.body.eligibilitySnapshot.graduatingWithinYear, true);
  assert.equal(allowed.body.eligibilitySnapshot.projectedTotalHours, 34);
  await ExtraHoursRequest.deleteMany({});
  await Course.updateOne({ _id: course._id }, { $set: { creditHours: 11 } });
  assert.equal((await rawExtraRequest()).status, 400);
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
  assert.equal(details.body.eligibility.eligible, true); assert.equal(details.body.eligibility.projectedTotalHours, 33);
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
  const multi = new URLSearchParams();
  for (const [key, values] of Object.entries({ advisorId: [id(advisor), id(otherAdvisor)], decision: ['Approved', 'Pending'], settlementOption: ['Wallet', 'Deferred Installment'], settlementStatus: ['Failed', 'Refunded'] })) {
    values.forEach(value => multi.append(key, value));
  }
  multi.set('studentId', '64-1234');
  const both = await http(coordinator, `/api/extra-hours/requests?${multi}`);
  assert.equal(both.status, 200); assert.equal(both.body.length, 2, 'options within filters match either value');
  multi.delete('settlementOption'); multi.append('settlementOption', 'Wallet');
  const walletOnly = await http(coordinator, `/api/extra-hours/requests?${multi}`);
  assert.equal(walletOnly.status, 200); assert.equal(walletOnly.body.length, 1, 'different filters combine');
  assert.equal(walletOnly.body[0]._id, original._id);
  assert.equal((await http(advisor, `/api/extra-hours/requests?advisorId=${id(advisor)}&advisorId=${id(otherAdvisor)}`)).status, 403);
  for (const invalid of ['decision=Approved&decision=unknown', 'advisorId=' + id(advisor) + '&advisorId=invalid', 'settlementStatus=Paid&settlementStatus=unknown']) {
    assert.equal((await http(coordinator, `/api/extra-hours/requests?${invalid}`)).status, 400);
  }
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
test('87 only Coordinator can decide; Administrator retains financial access separately', async () => {
  const created = (await submit()).body;
  const admin = await user('AdminDecision', 'Administrator');
  const normal = await user('NormalDecision', 'Normal Student');
  for (const actor of [admin, advisor, student, normal]) {
    for (const decision of ['Approved', 'Rejected']) {
      const response = await http(actor, `/api/extra-hours/requests/${created._id}/decide`, 'PATCH', { decision, note: 'Role boundary check' });
      assert.equal(response.status, 403, actor.role);
    }
  }
  assert.equal((await ExtraHoursRequest.findById(created._id)).coordinatorDecision, 'Pending');
  assert.equal((await decide(created, 'Rejected', 'Coordinator decision')).status, 200);
});
test('87 requires a response note and approval does not activate courses or hours', async () => {
  const created = (await submit()).body;
  for (const note of [null,'','  ','x'.repeat(1001)]) assert.equal((await decide(created,'Approved',note)).status,400);
  const response = await decide(created); assert.equal(response.status,200); assert.equal(response.body.isHoursActivated,false);
  assert.equal(response.body.eligibilitySnapshot.eligible,true); assert.equal((await Schedule.findById(schedule._id)).selectedCourses.filter(row => row.extraHoursRequest).length,0);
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
  await setScheduledHours(30);
  const created = (await submit()).body;
  assert.equal((await decide(created)).status, 200);
  assert.equal((await http(student, `/api/financial/me/extra-hours/${created._id}/choice`, 'POST', { choice: 'Pay Now' })).status, 200);
  return created;
}

for (const method of ['Wallet', 'Defer', 'Sandbox Gateway']) test(`91/92 ${method} activates approved courses without an existing schedule`, async () => {
  const request = await approvedPayment();
  await Schedule.deleteMany({ student: student._id });
  await User.updateOne({ _id: student._id }, { $set: { walletBalance: 5000 } });
  const path = `/api/financial/me/extra-hours/${request._id}`;
  const response = method === 'Defer'
    ? await http(student, path + '/choice', 'POST', { choice: 'Defer' })
    : await http(student, path + '/pay', 'POST', { method, ...(method === 'Sandbox Gateway' ? { scenario: 'approved' } : {}) });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  const saved = await Schedule.findOne({ student: student._id, term: term._id });
  assert.equal(saved.scheduleType, 'Advising');
  assert.equal(saved.status, 'Draft');
  assert.equal(saved.allowedCreditHours, 30);
  assert.equal(saved.selectedCourses.length, 1);
  assert.equal(id(saved.selectedCourses[0].extraHoursRequest), request._id);
  assert.equal((await ExtraHoursRequest.findById(request._id)).isHoursActivated, true);
  assert.equal(await FinancialRecord.countDocuments({ request: request._id }), 1);
  assert.equal((await User.findById(student._id)).walletBalance, method === 'Wallet' ? 2600 : 5000);
});

for (const scenario of ['declined', 'cancelled']) test(`91 ${scenario} payment without a schedule does not create a draft`, async () => {
  const request = await approvedPayment();
  await Schedule.deleteMany({ student: student._id });
  const response = await http(student, `/api/financial/me/extra-hours/${request._id}/pay`, 'POST', { method: 'Sandbox Gateway', scenario });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(await Schedule.countDocuments({ student: student._id }), 0);
  assert.equal((await ExtraHoursRequest.findById(request._id)).isHoursActivated, false);
  assert.equal(await FinancialRecord.countDocuments(), 0);
});

test('91 notification failure rolls back automatic draft creation and wallet debit', async () => {
  const request = await approvedPayment();
  await Schedule.deleteMany({ student: student._id });
  await User.updateOne({ _id: student._id }, { $set: { walletBalance: 5000 } });
  mock.method(Notification, 'updateOne', async () => { throw new Error('Injected notification failure'); });
  const response = await http(student, `/api/financial/me/extra-hours/${request._id}/pay`, 'POST', { method: 'Wallet' });
  assert.equal(response.status, 500);
  assert.equal(await Schedule.countDocuments({ student: student._id }), 0);
  assert.equal((await User.findById(student._id)).walletBalance, 5000);
  assert.equal((await ExtraHoursRequest.findById(request._id)).isHoursActivated, false);
  assert.equal(await FinancialRecord.countDocuments(), 0);
});

test('91 concurrent payments create one advising draft and add each course once', async () => {
  await Course.updateOne({ _id: course._id }, { $set: { creditHours: 1 } });
  const first = await approvedPayment();
  const another = await Course.create({ code: 'PAY501', name: 'Other approved course', creditHours: 1, totalHours: 1, courseType: 'core', offeringSeason: 'Winter' });
  await CourseOffering.create({ course: another._id, term: term._id, academicYear: term.academicYear, season: term.season, isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 5 }] });
  const second = (await submit([{ courseId: id(another) }])).body;
  assert.equal((await decide(second)).status, 200);
  assert.equal((await http(student, `/api/financial/me/extra-hours/${second._id}/choice`, 'POST', { choice: 'Pay Now' })).status, 200);
  await Schedule.deleteMany({ student: student._id });
  await User.updateOne({ _id: student._id }, { $set: { walletBalance: 10000 } });
  const responses = await Promise.all([first, second].map(request => http(student, `/api/financial/me/extra-hours/${request._id}/pay`, 'POST', { method: 'Wallet' })));
  assert.deepEqual(responses.map(response => response.status), [200, 200], JSON.stringify(responses));
  const drafts = await Schedule.find({ student: student._id, term: term._id });
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].selectedCourses.length, 2);
  assert.equal((await User.findById(student._id)).walletBalance, 8400);
});

for (const state of ['unpaid', 'insufficient wallet', 'declined card', 'paid']) test(`88 installment choice after Pay Now: ${state}`, async () => {
  const created = await approvedPayment();
  const path = `/api/financial/me/extra-hours/${created._id}`;
  if (state === 'insufficient wallet') {
    assert.equal((await http(student, `${path}/pay`, 'POST', { method: 'Wallet' })).status, 409);
  } else if (state === 'declined card') {
    const declined = await http(student, `${path}/pay`, 'POST', { method: 'Sandbox Gateway', scenario: 'declined' });
    assert.equal(declined.status, 200, JSON.stringify(declined.body));
  } else if (state === 'paid') {
    await User.updateOne({ _id: student._id }, { $set: { walletBalance: 5000 } });
    assert.equal((await http(student, `${path}/pay`, 'POST', { method: 'Wallet' })).status, 200);
  }
  const response = await http(student, `${path}/choice`, 'POST', { choice: 'Defer' });
  assert.equal(response.status, state === 'paid' ? 409 : 200, JSON.stringify(response.body));
  const saved = await ExtraHoursRequest.findById(created._id);
  assert.equal(saved.settlementStatus, state === 'paid' ? 'Paid' : 'Deferred to Next Installment');
  assert.equal(saved.isHoursActivated, true);
  assert.equal(await FinancialRecord.countDocuments({ request: created._id }), 1);
  if (state !== 'paid') {
    assert.equal(saved.paymentChoice, 'Defer');
    assert.equal((await http(student, `${path}/choice`, 'POST', { choice: 'Defer' })).status, 409);
    assert.equal(await FinancialRecord.countDocuments({ request: created._id }), 1);
  }
});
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

test('91 verified Paymob callback creates a missing advising draft only after successful payment', async () => {
  const { created, obj } = await gatewayFixture();
  await Schedule.deleteMany({ student: student._id });
  const response = await callback(obj);
  assert.equal(response.body.status, 'Completed', JSON.stringify(response.body));
  const saved = await Schedule.findOne({ student: student._id, term: term._id });
  assert.equal(saved.scheduleType, 'Advising');
  assert.equal(saved.selectedCourses.length, 1);
  assert.equal(id(saved.selectedCourses[0].extraHoursRequest), created._id);
});
test('91 Paymob callback verifies signature, amount, order and pending state before activating once', async () => {
  const { created, obj } = await gatewayFixture();
  assert.equal((await callback(obj, 'a'.repeat(128))).status, 401);
  assert.equal((await callback({ ...obj, amount_cents: 1 })).status, 409);
  assert.equal((await callback({ ...obj, order: { id: 999 } })).status, 404);
  assert.equal((await callback({ ...obj, pending: true })).body.status, 'Pending');
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.filter(row => row.extraHoursRequest).length, 0);
  assert.equal((await http(student, `/api/financial/me/extra-hours/${created._id}/pay`, 'POST', { method: 'Wallet' })).status, 409);
  assert.equal((await http(student, `/api/financial/me/extra-hours/${created._id}/choice`, 'POST', { choice: 'Defer' })).status, 409);
  for (let index = 0; index < 2; index++) assert.equal((await callback(obj)).body.status, 'Completed');
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.filter(row => row.extraHoursRequest).length, 1);
  assert.equal(await FinancialRecord.countDocuments({ request: created._id }), 1);
  assert.equal(await Notification.countDocuments({ recipientId: student._id, category: 'Payment Confirmation' }), 1);
  assert.equal(await PaymentAttempt.countDocuments({ provider: 'Paymob' }), 1);
});
test('91 failed provider checkout leaves retryable request without courses or receipt', async () => {
  const { created, obj } = await gatewayFixture();
  assert.equal((await callback({ ...obj, success: false })).body.status, 'Failed');
  assert.equal((await ExtraHoursRequest.findById(created._id)).settlementStatus, 'Failed');
  assert.equal(await FinancialRecord.countDocuments(), 0);
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.filter(row => row.extraHoursRequest).length, 0);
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
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.filter(row => row.extraHoursRequest).length, 1);
});
test('91 successful callback rolls back all writes if notification fails', async () => {
  const { created, obj } = await gatewayFixture();
  mock.method(Notification, 'updateOne', async () => { throw new Error('Injected notification failure'); });
  assert.equal((await callback(obj)).status, 500);
  assert.equal((await PaymentAttempt.findOne({ request: created._id })).status, 'Pending');
  assert.equal(await FinancialRecord.countDocuments(), 0);
  assert.equal((await Schedule.findById(schedule._id)).selectedCourses.filter(row => row.extraHoursRequest).length, 0);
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
