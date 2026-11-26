import {findEligibleSwapGroups} from '../services/findEligibleSwapGroupsService.js';
import { updateCourseOffering } from '../controllers/courseOfferingController.js';
import { before, after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import app from '../server.js';
import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import Schedule from '../models/Schedule.js';
import ActivityLog from '../models/ActivityLog.js';
import Notification from '../models/Notification.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';

process.env.JWT_SECRET = 'isolated-schedule-template-test-secret';

const models = [User, AcademicTerm, Course, CourseOffering, ScheduleTemplate, Schedule, ActivityLog, Notification, ExtraHoursRequest];
let replset, server, base, f;

before(async () => {
  replset = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replset.getUri());
  await Promise.all(models.map(model => model.init()));
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = 'http://127.0.0.1:' + server.address().port + '/api/schedule-templates';
}, { timeout: 120000 });

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  if (replset) await replset.stop();
});

beforeEach(async () => {
  // These collections belong exclusively to the temporary replica set above.
  await Promise.all(models.map(model => model.deleteMany({})));
  const account = (name, role, extras = {}) => User.create({
    fullName: name, email: name.toLowerCase().replaceAll(' ', '.') + (role.includes('Student') ? '@student.guc.edu.eg' : '@guc.edu.eg'),
    password: 'isolated-test-password', role, major: 'CS', currentSemester: 3,
    ...extras,
  });
  const [coordinator, admin, advisor, alice, bob, advising, inactive, wrongMajor, wrongSemester] = await Promise.all([
    account('Test Coordinator', 'Coordinator'), account('Test Administrator', 'Administrator'), account('Test Advisor', 'Advisor'),
    account('Alice Normal', 'Normal Student', { studentId: '64-10001' }),
    account('Bob Normal', 'Normal Student', { studentId: '64-10002' }),
    account('Advising Student', 'Advising Student'), account('Inactive Student', 'Normal Student', { isActive: false }),
    account('Other Major', 'Normal Student', { major: 'DMET' }), account('Other Semester', 'Normal Student', { currentSemester: 5 }),
  ]);
  const now = Date.now(), day = 86400000;
  const termInput = name => ({
    name, academicYear: '2026/2027', season: 'Winter', termStartDate: new Date(now - 5 * day), termEndDate: new Date(now + 60 * day),
    teachingStartDate: new Date(now - 4 * day), teachingEndDate: new Date(now + 59 * day),
    advisingDeadline: new Date(now - day), normalStudentSwapDeadline: new Date(now - day),
  });
  const [term, otherTerm] = await Promise.all([AcademicTerm.create(termInput('Main test term')), AcademicTerm.create(termInput('Other test term'))]);
  const courseInput = (code, extra = {}) => ({
    code, name: code + ' course', creditHours: 6, lectureHours: 2, tutorialHours: 2, labHours: 2, totalHours: 6,
    courseType: 'core', major: 'Both', recommendedSemester: 3, offeringSeason: 'Winter', ...extra,
  });
  const [course, extraCourse] = await Promise.all([
    Course.create(courseInput('CSEN 301')),
    Course.create(courseInput('CSEN 302', { creditHours: 2, lectureHours: 2, tutorialHours: 0, labHours: 0, totalHours: 2 })),
  ]);
  const slot = (componentType, groupNumber, dayName, startTime, endTime) => ({
    componentType, groupNumber, tutorialNumber: componentType === 'lecture' ? undefined : groupNumber === '15' ? '11' : '1', day: dayName, startTime, endTime, room: 'C7.101', maxCapacity: 2, assignedStudentCount: 0, remainingCapacity: 2,
  });
  const offeringInput = (courseId, termId, slots) => ({
    course: courseId, term: termId, academicYear: '2026/2027', season: 'Winter',
    eligibleMajorGroups: [{ major: 'Both', semester: 3 }], isPublished: true, slots,
  });
  const slots = [
    slot('lecture', '14', 'Monday', '08:30', '10:00'),
    slot('tutorial', '14', 'Tuesday', '10:00', '11:30'),
    slot('tutorial', '14', 'Wednesday', '10:00', '11:30'),
    slot('lab', '14', 'Thursday', '10:00', '11:30'),
    slot('lab', '14', 'Friday', '10:00', '11:30'),
    slot('lecture', '15', 'Monday', '08:30', '10:00'),
    slot('tutorial', '15', 'Wednesday', '10:00', '11:30'),
    slot('lab', '15', 'Thursday', '10:00', '11:30'),
  ];
  const [offering, otherOffering, extraOffering] = await Promise.all([
    CourseOffering.create(offeringInput(course._id, term._id, slots)),
    CourseOffering.create(offeringInput(course._id, otherTerm._id, slots.map(slot => ({ ...slot, groupNumber: '20' })))),
    CourseOffering.create(offeringInput(extraCourse._id, term._id, [slot('lecture', '14', 'Monday', '09:00', '10:30')])),
  ]);
  f = { coordinator, admin, advisor, alice, bob, advising, inactive, wrongMajor, wrongSemester, term, otherTerm, course, extraCourse, offering, otherOffering, extraOffering };
});

async function request(path = '', method = 'GET', body, actor = f.coordinator) {
  const response = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: 'Bearer ' + jwt.sign({}, process.env.JWT_SECRET, { subject: String(actor._id) }) } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json() };
}

const refs = (offering = f.offering, tutorial = 1, lab = 3) => [0, tutorial, lab].map(index => ({ courseOffering: String(offering._id), slotId: String(offering.slots[index]._id) }));
const templateInput = (patch = {}) => ({
  term: String(f.term._id), major: 'CS', semester: 3, studyGroup: 'G14', courseIds: [String(f.course._id)], slots: refs(), isPublished: true, ...patch,
});
async function createTemplate(patch = {}) {
  if (patch.studyGroup?.trim().toUpperCase() === 'G15' && patch.slots?.length !== 0) patch = { ...patch, slots: [5,6,7].map(index => ({ courseOffering: String(f.offering._id), slotId: String(f.offering.slots[index]._id) })) };
  const result = await request('', 'POST', templateInput(patch));
  assert.equal(result.status, 201, JSON.stringify(result.body));
  return result.body;
}
const assign = (template, student = f.alice, previous = {}) => request('/' + template._id + '/students/' + student._id, 'PUT', {
  updatedAt: template.updatedAt, expectedGroup: null, expectedVersion: 0, tutorialNumber: ['G15','15'].includes(template.studyGroup) ? '11' : '1', ...previous,
});
const cohortQuery = (term = f.term) => '?term=' + term._id + '&major=CS&semester=3';
const capacity = async (index, fields) => CourseOffering.updateOne({ _id: f.offering._id }, { $set: Object.fromEntries(Object.entries(fields).map(([key, value]) => ['slots.' + index + '.' + key, value])) });

describe('Req 28 — standard schedule template setup', () => {
  it('publishing requires the curriculum meeting count for every component and tutorial track', async () => {
    await Course.updateOne({ _id: f.course._id }, { $set: { lectureHours: 4 } });
    const missing = await request('', 'POST', templateInput());
    assert.equal(missing.status, 400);
    assert.match(missing.body.message, /requires 2 lecture/);
    const added = { ...f.offering.slots[0].toObject(), _id: new mongoose.Types.ObjectId(), day: 'Friday', startTime: '15:45', endTime: '17:15' };
    f.offering.slots.push(added); await f.offering.save();
    const fullRefs = [...refs(), { courseOffering: String(f.offering._id), slotId: String(added._id) }];
    const complete = await request('', 'POST', templateInput({ slots: fullRefs }));
    assert.equal(complete.status, 201, JSON.stringify(complete.body));
    assert.equal(complete.body.slots.filter(s => s.componentType === 'lecture').length, 2);
  });
  it('restricts reads and mutations to active coordinators', async () => {
    for (const actor of [null, f.admin, f.advisor, f.alice]) {
      const status = actor ? 403 : 401;
      for (const [path, method, body] of [
        ['', 'GET'], ['/options', 'GET'], ['/offerings' + cohortQuery(), 'GET'], ['/students' + cohortQuery(), 'GET'],
        ['', 'POST', templateInput()], ['/' + f.course._id, 'PATCH', { studyGroup: 'G15' }],
        ['/' + f.course._id + '/students/' + f.alice._id, 'PUT', {}],
      ]) assert.equal((await request(path, method, body, actor)).status, status);
    }
    assert.equal((await request('/options')).status, 200);
  });

  it('normalizes group identity, derives snapshots, and leaves seats untouched until assignment', async () => {
    const template = await createTemplate({ studyGroup: '  g14  ' });
    assert.equal(template.studyGroup, 'G14');
    assert.equal(template.term.name, f.term.name);
    assert.equal(template.courseIds[0].code, f.course.code);
    assert.deepEqual(template.courseCodes, [f.course.code]);
    assert.deepEqual(template.slots.map(slot => slot.componentType), ['lecture', 'tutorial', 'lab']);
    assert.equal(template.slots[0].course.code, f.course.code);
    assert.equal(template.slots[0].room, 'C7.101');
    assert.equal((await request('', 'POST', templateInput({ studyGroup: 'g14' }))).status, 409);
    const offering = await CourseOffering.findById(f.offering._id).lean();
    assert.ok(offering.slots.every(slot => slot.assignedStudentCount === 0 && slot.remainingCapacity === 2));
    const list = await request(cohortQuery() + '&isPublished=true&studyGroup=g14');
    assert.equal(list.body.total, 1);
    assert.equal(list.body.items[0]._id, template._id);
    assert.equal((await request('/' + template._id)).body.studyGroup, 'G14');
  });

  it('enforces unique group identity for concurrent creates', async () => {
    const results = await Promise.all([request('', 'POST', templateInput()), request('', 'POST', templateInput({ studyGroup: ' g14 ' }))]);
    assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
    assert.equal(await ScheduleTemplate.countDocuments(), 1);
  });

  it('allows an incomplete draft and refuses publication until every required component is selected', async () => {
    const draft = await createTemplate({ isPublished: false, slots: [] });
    assert.equal(draft.slots.length, 0);
    for (const slots of [[], refs().slice(0, 1), refs().slice(0, 2)]) {
      const result = await request('/' + draft._id, 'PATCH', { isPublished: true, slots, updatedAt: draft.updatedAt });
      assert.equal(result.status, 400, JSON.stringify(result.body));
      assert.equal((await ScheduleTemplate.findById(draft._id)).isPublished, false);
    }
    assert.equal((await assign(draft)).status, 409);
    const published = await request('/' + draft._id, 'PATCH', { isPublished: true, slots: refs(), updatedAt: draft.updatedAt });
    assert.equal(published.status, 200);
    assert.equal(published.body.isPublished, true);
  });

  it('rejects malformed fields, repeated courses or components, and forged slot details', async () => {
    for (const patch of [
      { term: 'invalid' }, { major: 'Other' }, { semester: 0 }, { semester: 3.5 }, { semester: 11 }, { studyGroup: ' ' },
      { isPublished: null }, { courseIds: [] }, { courseIds: [String(f.course._id), String(f.course._id)] },
      { courseCodes: ['FORGED'] }, { slots: [...refs(), refs()[1]] },
      { slots: [refs()[0], { ...refs()[1], room: 'FORGED' }, refs()[2]] },
    ]) assert.equal((await request('', 'POST', templateInput(patch))).status, 400, JSON.stringify(patch));
    assert.equal(await ScheduleTemplate.countDocuments(), 0);
  });

  it('requires current published offerings in the selected term and cohort, and rejects foreign slots', async () => {
    for (const patch of [
      { term: String(f.otherTerm._id) },
      { courseIds: [String(new mongoose.Types.ObjectId())] },
      { slots: [{ courseOffering: String(f.extraOffering._id), slotId: String(f.extraOffering.slots[0]._id) }, ...refs().slice(1)] },
      { slots: [{ courseOffering: String(f.offering._id), slotId: String(new mongoose.Types.ObjectId()) }, ...refs().slice(1)] },
    ]) assert.equal((await request('', 'POST', templateInput(patch))).status, 400);
    await CourseOffering.updateOne({ _id: f.offering._id }, { $set: { eligibleMajorGroups: [{ major: 'DMET', semester: 3 }] } });
    assert.equal((await request('', 'POST', templateInput())).status, 400);
    assert.equal((await request('/offerings' + cohortQuery())).body.items.some(item => item._id === String(f.offering._id)), false);
    await CourseOffering.updateOne({ _id: f.offering._id }, { $set: { eligibleMajorGroups: [{ major: 'Both', semester: 3 }], isPublished: false } });
    assert.equal((await request('', 'POST', templateInput())).status, 400);
  });

  it('rejects overlaps and permits adjacent sessions', async () => {
    const input = templateInput({ courseIds: [String(f.course._id), String(f.extraCourse._id)], slots: [...refs(), { courseOffering: String(f.extraOffering._id), slotId: String(f.extraOffering.slots[0]._id) }] });
    assert.equal((await request('', 'POST', input)).status, 400);
    await CourseOffering.updateOne({ _id: f.extraOffering._id }, { $set: { 'slots.0.startTime': '10:00', 'slots.0.endTime': '11:30' } });
    assert.equal((await request('', 'POST', input)).status, 201);
  });
});

describe('Req 29 — standard schedule template editing', () => {
  it('selects existing offering slots when creating and editing without changing their timings or capacities', async () => {
    const beforeSlots = (await CourseOffering.findById(f.offering._id).lean()).slots;
    const beforeCount = await CourseOffering.countDocuments();
    const template = await createTemplate({ studyGroup: '14' });
    assert.equal(template.major, 'CS');
    assert.equal(template.slots.find(s => s.componentType === 'tutorial').day, 'Tuesday');
    const edited = await request('/' + template._id, 'PATCH', { slots: refs(f.offering, 2, 4), updatedAt: template.updatedAt });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    const tutorial = edited.body.slots.find(s => s.componentType === 'tutorial');
    assert.equal(tutorial.slotId, String(f.offering.slots[2]._id));
    assert.equal(tutorial.day, 'Wednesday');
    assert.equal(tutorial.startTime, f.offering.slots[2].startTime);
    assert.deepEqual((await CourseOffering.findById(f.offering._id).lean()).slots, beforeSlots);
    assert.equal(await CourseOffering.countDocuments(), beforeCount);
  });
  it('edits major, semester and study group with validated slots and rejects duplicates or stale edits', async () => {
    const template = await createTemplate();
    await createTemplate({ studyGroup: 'G15', isPublished: false, slots: [] });
    assert.equal((await request('/' + template._id, 'PATCH', { term: String(f.otherTerm._id), updatedAt: template.updatedAt })).status, 400);
    assert.equal((await request('/' + template._id, 'PATCH', { semester: 4, updatedAt: template.updatedAt })).status, 400);
    await CourseOffering.updateOne({ _id: f.offering._id }, { $set: { eligibleMajorGroups: [{ major: 'Both', semester: 3 }, { major: 'Both', semester: 5 }] } });
    const changed = await request('/' + template._id, 'PATCH', { major: 'DMET', semester: 5, studyGroup: '14', slots: refs(f.offering, 2), updatedAt: template.updatedAt });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    assert.equal(changed.body.major, 'DMET');
    assert.equal(changed.body.semester, 5);
    assert.equal(changed.body.studyGroup, '14');
    assert.equal((await request('/' + template._id, 'PATCH', { studyGroup: 'G17', updatedAt: template.updatedAt })).status, 409);
    const group15 = [5,6,7].map(index => ({ courseOffering: String(f.offering._id), slotId: String(f.offering.slots[index]._id) }));
    assert.equal((await request('/' + template._id, 'PATCH', { major: 'CS', semester: 3, studyGroup: 'G15', slots: group15, updatedAt: changed.body.updatedAt })).status, 409);
    const moved = await request('/' + template._id, 'PATCH', { studyGroup: 'G15', slots: group15, updatedAt: changed.body.updatedAt });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    assert.ok(moved.body.slots.every(slot => slot.groupNumber === '15'));
  });

  it('blocks removal of assigned slots, synchronizes additions and protects assigned group identity', async () => {
    const template = await createTemplate();
    assert.equal((await assign(template)).status, 200);
    const beforeSchedule = await Schedule.findOne({ student: f.alice._id }).lean();
    const beforeOffering = await CourseOffering.findById(f.offering._id).lean();
    const rejected = await request('/' + template._id, 'PATCH', { slots: refs(f.offering, 2), updatedAt: template.updatedAt });
    assert.equal(rejected.status, 409);
    assert.match(rejected.body.message, /Cannot remove a slot assigned/);
    assert.deepEqual(await Schedule.findById(beforeSchedule._id).lean(), beforeSchedule);
    assert.deepEqual((await CourseOffering.findById(f.offering._id).lean()).slots, beforeOffering.slots);
    assert.equal((await assign(template, f.bob)).status, 200);
    // The added meeting is required by an increased curriculum contact-hour count.
    f.course.tutorialHours = 4; f.course.creditHours = 8; f.course.totalHours = 8; await f.course.save();
    const edited = await request('/' + template._id, 'PATCH', { slots: [...refs(), refs(f.offering, 2)[1]], updatedAt: template.updatedAt });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    for (const student of [f.alice, f.bob]) {
      const saved = await Schedule.findOne({ student: student._id }).lean();
      assert.equal(saved.assignedSlots.length, 4);
      assert.equal(saved.version, 2);
      assert.equal(saved.totalRegisteredHours, f.course.creditHours);
    }
    assert.equal((await CourseOffering.findById(f.offering._id)).slots[2].assignedStudentCount, 2);
    for (const patch of [{ studyGroup: 'G99' }, { major: 'DMET' }, { semester: 5 }, { term: String(f.otherTerm._id) }, { isPublished: false }]) {
      assert.equal((await request('/' + template._id, 'PATCH', { ...patch, updatedAt: edited.body.updatedAt })).status, 409);
    }
    assert.equal((await assign(template, f.bob)).status, 409, 'an assignment using the old template revision is refused');
    assert.equal(await Schedule.countDocuments({ student: f.bob._id }), 1);
  });

  it('rolls back all template and schedule updates if a new slot cannot seat every assigned student', async () => {
    const template = await createTemplate();
    assert.equal((await assign(template, f.alice)).status, 200);
    assert.equal((await assign(template, f.bob)).status, 200);
    await CourseOffering.updateOne({ _id: f.extraOffering._id }, { $set: { 'slots.0.day': 'Saturday', 'slots.0.maxCapacity': 1, 'slots.0.remainingCapacity': 1 } });
    const before = await Schedule.find().sort({ _id: 1 }).lean();
    const beforeTemplate = (await request('/' + template._id)).body;
    const added = { courseOffering: String(f.extraOffering._id), slotId: String(f.extraOffering.slots[0]._id) };
    const failed = await request('/' + template._id, 'PATCH', { courseIds: [String(f.course._id), String(f.extraCourse._id)], slots: [...refs(), added], updatedAt: template.updatedAt });
    assert.equal(failed.status, 409, JSON.stringify(failed.body));
    assert.match(failed.body.message, /full/);
    assert.deepEqual(await Schedule.find().sort({ _id: 1 }).lean(), before);
    assert.equal((await CourseOffering.findById(f.extraOffering._id)).slots[0].assignedStudentCount, 0);
    assert.deepEqual((await request('/' + template._id)).body, beforeTemplate);
  });

  it('protects historical processed groups without sourceTemplate after the student advances to another semester', async () => {
    const template = await createTemplate();
    await Schedule.create({ student: f.alice._id, term: f.term._id, scheduleType: 'Standard', status: 'Processed', studyGroup: template.studyGroup, allowedCreditHours: 34 });
    await User.updateOne({ _id: f.alice._id }, { $set: { currentSemester: 5 } });
    for (const patch of [{ studyGroup: 'G99' }, { isPublished: false }]) {
      assert.equal((await request('/' + template._id, 'PATCH', { ...patch, updatedAt: template.updatedAt })).status, 409);
    }
  });
});

describe('Req 30 — normal student cohort-group mapping', () => {
  it('creates a processed Standard schedule, reserves seats, updates the student, and records the coordinator', async () => {
    const template = await createTemplate();
    const result = await assign(template);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.previousGroup, null);
    assert.equal(result.body.student.studyGroup, 'G14');
    const schedule = await Schedule.findOne({ student: f.alice._id, term: f.term._id }).lean();
    assert.equal(schedule.status, 'Processed');
    assert.equal(schedule.scheduleType, 'Standard');
    assert.equal(String(schedule.sourceTemplate), template._id);
    assert.equal(schedule.version, 1);
    assert.equal(schedule.selectedCourses[0].courseCode, f.course.code);
    assert.equal(schedule.totalRegisteredHours, 6);
    assert.equal(schedule.remainingCreditHours, 28);
    assert.equal(schedule.assignedSlots.length, 3);
    assert.equal(String(schedule.processedBy), String(f.coordinator._id));
    assert.ok(schedule.processedAt instanceof Date);
    const student = await User.findById(f.alice._id).lean();
    assert.equal(student.studyGroup, 'G14');
    assert.equal(student.workflowStatus, 'Schedule Assigned');
    const offering = await CourseOffering.findById(f.offering._id).lean();
    assert.deepEqual(offering.slots.map(slot => [slot.assignedStudentCount, slot.remainingCapacity]), [[1, 1], [1, 1], [0, 2], [1, 1], [0, 2], [0,2], [0,2], [0,2]]);
    const log = await ActivityLog.findOne({ student: f.alice._id }).lean();
    assert.equal(log.action, 'Schedule Processed');
    assert.equal(log.scheduleVersion, 1);
    assert.equal(log.staffEmail, f.coordinator.email);
    assert.equal(log.metadata.newGroup, 'G14');
    const auditResponse = await fetch(base.replace('/schedule-templates', '/schedule-audit'), {
      headers: { Authorization: 'Bearer ' + jwt.sign({}, process.env.JWT_SECRET, { subject: String(f.coordinator._id) }) },
    });
    const auditHistory = await auditResponse.json();
    assert.equal(auditResponse.status, 200);
    assert.ok(auditHistory.items.some(entry => entry.action === 'Schedule Processed' && entry.relatedEntity.identifier === f.alice.studentId));
    const notification = await Notification.findOne({ recipientId: f.alice._id }).lean();
    assert.equal(notification.category, 'Schedule Processed');
    assert.equal(notification.actionLink, '/student/schedule');
    assert.equal(notification.isRead, false);
    assert.equal((await assign(template, f.alice, { expectedGroup: 'G14', expectedVersion: 1 })).status, 409);
    assert.equal(await ActivityLog.countDocuments(), 1);
    assert.equal(await Notification.countDocuments(), 1);
  });

  it('preserves a registered Bachelor Project when assigning a normal student’s draft', async () => {
    const template = await createTemplate();
    await Schedule.create({ student: f.alice._id, term: f.term._id, scheduleType: 'Standard', status: 'Draft',
      allowedCreditHours: 34, selectedCourses: [{ courseCode: 'BACHELOR-PROJECT', courseName: 'Bachelor Project',
        isBachelorProject: true, creditHours: 0, bachelorSeason: f.term.season }] });
    assert.equal((await assign(template, f.alice, { expectedVersion: 1 })).status, 409);
    const payment = await ExtraHoursRequest.create({ student: f.alice._id, advisor: f.coordinator._id, term: f.term._id,
      requestedCourses: [{ course: f.course._id, creditHours: 6, pricePerHour: 800, subtotal: 4800 }],
      totalRequestedHours: 6, totalCost: 4800, coordinatorDecision: 'Approved', settlementStatus: 'Paid', isHoursActivated: true });
    await Schedule.updateOne({ student: f.alice._id, term: f.term._id }, { $push: { selectedCourses: {
      course: f.course._id, courseCode: f.course.code, creditHours: 6, extraHoursRequest: payment._id,
    } } });
    const result = await assign(template, f.alice, { expectedVersion: 1 });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const schedule = await Schedule.findOne({ student: f.alice._id, term: f.term._id }).lean();
    assert.equal(schedule.status, 'Processed');
    assert.equal(schedule.selectedCourses.filter(course => course.isBachelorProject).length, 1);
    assert.equal(String(schedule.selectedCourses.find(course => !course.isBachelorProject).extraHoursRequest), String(payment._id));
    assert.ok(schedule.assignedSlots.length > 0);
  });

  it('lists only active normal students in the cohort and uses term schedules instead of the global group field', async () => {
    await User.updateOne({ _id: f.alice._id }, { $set: { studyGroup: 'HISTORICAL' } });
    await Schedule.create({ student: f.alice._id, term: f.otherTerm._id, scheduleType: 'Standard', status: 'Processed', studyGroup: 'HISTORICAL', allowedCreditHours: 34, version: 4 });
    const list = await request('/students' + cohortQuery());
    assert.equal(list.status, 200);
    assert.equal(list.body.total, 2);
    assert.deepEqual(list.body.items.map(student => student.fullName), ['Alice Normal', 'Bob Normal']);
    assert.ok(list.body.items.every(student => student.studyGroup === null && student.scheduleVersion === 0));
    assert.ok(list.body.items.every(student => !('password' in student)));
    const historical = await request('/students' + cohortQuery(f.otherTerm) + '&search=64-10001');
    assert.equal(historical.body.items[0].studyGroup, 'HISTORICAL');
    assert.equal(historical.body.items[0].scheduleVersion, 4);
    assert.equal((await request('/students' + cohortQuery() + '&limit=1&page=2')).body.items[0].fullName, 'Bob Normal');
  });

  it('rejects ineligible students, missing revision data, stale assignments, and existing advising schedules', async () => {
    const template = await createTemplate();
    for (const student of [f.advising, f.inactive, f.wrongMajor, f.wrongSemester]) assert.equal((await assign(template, student)).status, 400);
    const path = '/' + template._id + '/students/' + f.alice._id;
    for (const body of [
      { expectedGroup: null, expectedVersion: 0 }, { updatedAt: template.updatedAt, expectedGroup: null },
      { updatedAt: template.updatedAt, expectedVersion: 0 }, { updatedAt: template.updatedAt, expectedGroup: null, expectedVersion: -1 },
    ]) assert.equal((await request(path, 'PUT', body)).status, 400);
    assert.equal((await assign(template, f.alice, { expectedGroup: 'G99' })).status, 409);
    assert.equal((await assign(template, f.alice, { expectedVersion: 1 })).status, 409);
    // Keep the advising deadline open only for this fixture's advising schedule.
    await AcademicTerm.updateOne({ _id: f.term._id }, { $set: { advisingDeadline: new Date(Date.now() + 86400000) } });
    await Schedule.create({ student: f.alice._id, term: f.term._id, scheduleType: 'Advising', allowedCreditHours: 34 });
    assert.equal((await assign(template)).status, 409);
    assert.equal((await Schedule.findOne({ student: f.alice._id })).scheduleType, 'Advising');
    assert.equal(await ActivityLog.countDocuments(), 0);
  });

  it('reassigns to the new group slots and releases all old group allocations', async () => {
    await capacity(0, { maxCapacity: 1, remainingCapacity: 1 });
    const first = await createTemplate();
    const second = await createTemplate({ studyGroup: 'G15', slots: refs(f.offering, 2) });
    assert.equal((await assign(first)).status, 200);
    const result = await assign(second, f.alice, { expectedGroup: 'G14', expectedVersion: 1 });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.previousGroup, 'G14');
    assert.equal(result.body.schedule.version, 2);
    assert.equal(result.body.schedule.sourceTemplate, second._id);
    assert.equal((await User.findById(f.alice._id)).studyGroup, 'G15');
    const offering = await CourseOffering.findById(f.offering._id).lean();
    assert.deepEqual(offering.slots.map(slot => [slot.assignedStudentCount, slot.remainingCapacity]), [[0, 1], [0, 2], [0, 2], [0, 2], [0, 2], [1,1], [1,1], [1,1]]);
    assert.equal(await Schedule.countDocuments(), 1);
    assert.equal(await ActivityLog.countDocuments(), 2);
    assert.equal((await assign(first, f.alice, { expectedGroup: 'G14', expectedVersion: 1 })).status, 409);
  });

  it('rolls back seat changes, the schedule, the user, and the log when a target slot is full', async () => {
    const first = await createTemplate();
    const second = await createTemplate({ studyGroup: 'G15', slots: refs(f.offering, 2) });
    assert.equal((await assign(first)).status, 200);
    await capacity(6, { assignedStudentCount: 2, remainingCapacity: 0 });
    const before = {
      offering: await CourseOffering.findById(f.offering._id).lean(), schedule: await Schedule.findOne({ student: f.alice._id }).lean(),
      student: await User.findById(f.alice._id).lean(), logCount: await ActivityLog.countDocuments(),
    };
    const result = await assign(second, f.alice, { expectedGroup: 'G14', expectedVersion: 1 });
    assert.equal(result.status, 409, JSON.stringify(result.body));
    assert.deepEqual(await CourseOffering.findById(f.offering._id).lean(), before.offering);
    assert.deepEqual(await Schedule.findById(before.schedule._id).lean(), before.schedule);
    assert.deepEqual(await User.findById(f.alice._id).lean(), before.student);
    assert.equal(await ActivityLog.countDocuments(), before.logCount);
  });

  it('allows only one of two students competing for the last seat and leaves the loser unassigned', async () => {
    await capacity(0, { maxCapacity: 1, remainingCapacity: 1 });
    const template = await createTemplate();
    const results = await Promise.all([assign(template, f.alice), assign(template, f.bob)]);
    assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
    assert.equal(await Schedule.countDocuments(), 1);
    assert.equal(await ActivityLog.countDocuments(), 1);
    assert.equal(await Notification.countDocuments(), 1);
    const offering = await CourseOffering.findById(f.offering._id).lean();
    assert.deepEqual(offering.slots.map(slot => slot.assignedStudentCount), [1, 1, 0, 1, 0, 0, 0, 0]);
    assert.equal(offering.slots[0].remainingCapacity, 0);
    const loser = results[0].status === 409 ? f.alice : f.bob;
    assert.equal((await User.findById(loser._id)).studyGroup, undefined);
  });

  it('allows only one concurrent initial group assignment for the same student', async () => {
    const first = await createTemplate();
    const second = await createTemplate({ studyGroup: 'G15', slots: refs(f.offering, 2) });
    const results = await Promise.all([assign(first), assign(second)]);
    assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
    const winner = results.find(result => result.status === 200).body;
    assert.equal(await Schedule.countDocuments(), 1);
    assert.equal(await ActivityLog.countDocuments(), 1);
    assert.equal(await Notification.countDocuments(), 1);
    assert.equal((await User.findById(f.alice._id)).studyGroup, winner.student.studyGroup);
    const offering = await CourseOffering.findById(f.offering._id).lean();
    assert.equal(offering.slots.reduce((sum, slot) => sum + slot.assignedStudentCount, 0), 3);
  });

  it('refuses an outdated published slot snapshot and permits assignment after refreshing the template', async () => {
    const template = await createTemplate();
    await CourseOffering.updateOne({ _id: f.offering._id }, { $set: { 'slots.0.room': 'D4.201' } });
    assert.equal((await assign(template)).status, 409);
    assert.equal(await Schedule.countDocuments(), 0);
    assert.equal(await ActivityLog.countDocuments(), 0);
    assert.ok((await CourseOffering.findById(f.offering._id)).slots.every(slot => slot.assignedStudentCount === 0));
    const refreshed = await request('/' + template._id, 'PATCH', { slots: refs(), updatedAt: template.updatedAt });
    assert.equal(refreshed.status, 200);
    assert.equal(refreshed.body.slots[0].room, 'D4.201');
    assert.equal((await assign(refreshed.body)).status, 200);
  });

  it('rejects invalid capacity counters without allocating seats or creating a schedule', async () => {
    const template = await createTemplate();
    await capacity(0, { assignedStudentCount: 1, remainingCapacity: 2 });
    assert.equal((await assign(template)).status, 409);
    assert.equal(await Schedule.countDocuments(), 0);
    assert.equal(await ActivityLog.countDocuments(), 0);
    assert.equal((await User.findById(f.alice._id)).studyGroup, undefined);
  });

  it('assigns a student independently in another term without altering the original schedule or seats', async () => {
    const first = await createTemplate();
    const second = await createTemplate({ term: String(f.otherTerm._id), slots: refs(f.otherOffering), studyGroup: 'G20' });
    assert.equal((await assign(first)).status, 200);
    const oldSchedule = await Schedule.findOne({ student: f.alice._id, term: f.term._id }).lean();
    const oldOffering = await CourseOffering.findById(f.offering._id).lean();
    assert.equal((await assign(second)).status, 200);
    assert.equal(await Schedule.countDocuments({ student: f.alice._id }), 2);
    assert.deepEqual(await Schedule.findById(oldSchedule._id).lean(), oldSchedule);
    assert.deepEqual(await CourseOffering.findById(f.offering._id).lean(), oldOffering);
    assert.equal((await request('/students' + cohortQuery())).body.items[0].studyGroup, 'G14');
    assert.equal((await request('/students' + cohortQuery(f.otherTerm))).body.items[0].studyGroup, 'G20');
  });
});

it('rejects Winter even and Spring odd templates before writing schedules or templates', async () => {
  const winter = await request('', 'POST', templateInput({ semester: 4 }));
  assert.equal(winter.status, 400);
  assert.match(winter.body.message, /odd semesters/);
  await AcademicTerm.updateOne({ _id: f.term._id }, { $set: { season: 'Spring' } });
  const spring = await request('', 'POST', templateInput({ semester: 3 }));
  assert.equal(spring.status, 400);
  assert.match(spring.body.message, /even semesters/);
  assert.equal(await ScheduleTemplate.countDocuments(), 0);
});

it('filters offering options and rejects meetings from another parent group', async () => {
  const options = await request('/offerings' + cohortQuery() + '&studyGroup=G14');
  assert.equal(options.status,200);
  assert.ok(options.body.items.find(item=>item._id===String(f.offering._id)).slots.every(slot=>slot.groupNumber==='14'));
  for (const index of [5,6,7]) {
    const mixed=[...refs()]; mixed[index===5?0:index===6?1:2]={courseOffering:String(f.offering._id),slotId:String(f.offering.slots[index]._id)};
    const result=await request('', 'POST', templateInput({slots:mixed}));
    assert.equal(result.status,400,JSON.stringify(result.body));
  }
  const template=await createTemplate();
  assert.equal((await request('/'+template._id,'PATCH',{studyGroup:'G15',updatedAt:template.updatedAt})).status,400);
});

it('moves an unassigned template to another term with current eligible slots and preserves the old record on invalid moves', async () => {
  const template = await createTemplate();
  const moved = await request('/' + template._id, 'PATCH', {
    term: String(f.otherTerm._id), studyGroup: 'G20', slots: refs(f.otherOffering), updatedAt: template.updatedAt,
  });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  assert.equal(moved.body.term._id, String(f.otherTerm._id));
  assert.ok(moved.body.slots.every(slot => slot.courseOffering === String(f.otherOffering._id)));
  assert.equal((await request('/' + template._id, 'PATCH', {term: String(f.term._id), updatedAt: moved.body.updatedAt})).status, 400);
  assert.deepEqual((await request('/' + template._id)).body, moved.body);
  await AcademicTerm.updateOne({_id: f.term._id}, {$set: {season: 'Spring'}});
  const parity = await request('/' + template._id, 'PATCH', {term: String(f.term._id), studyGroup: 'G14', slots: refs(), updatedAt: moved.body.updatedAt});
  assert.equal(parity.status, 400);
  assert.match(parity.body.message, /even semesters/);
  assert.deepEqual((await request('/' + template._id)).body, moved.body);
});

it('creates and edits multiple lectures and tutorials, and allocates each selected meeting once', async () => {
  f.course.lectureHours = 4; f.course.tutorialHours = 4; f.course.creditHours = 10; f.course.totalHours = 10; await f.course.save();
  const offering = await CourseOffering.findById(f.offering._id);
  offering.slots.push({ ...offering.slots[0].toObject(), _id: new mongoose.Types.ObjectId(), day: 'Saturday', room: 'Extra lecture room' });
  await offering.save();
  const extra = {courseOffering: String(offering._id), slotId: String(offering.slots.at(-1)._id)};
  const meetings = [...refs(), extra, refs(f.offering, 2)[1]];
  const created = await request('', 'POST', templateInput({slots: meetings}));
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.slots.filter(slot => slot.componentType === 'lecture').length, 2);
  assert.equal(created.body.slots.filter(slot => slot.componentType === 'tutorial').length, 2);
  const template = created.body;
  for (const reference of [meetings[0], meetings[1], meetings[2]]) {
    const duplicate = await request('/' + template._id, 'PATCH', {slots:[...meetings, reference], updatedAt:template.updatedAt});
    assert.equal(duplicate.status,400);
    assert.match(duplicate.body.message,/same slot/);
    assert.deepEqual((await request('/' + template._id)).body, template);
    const rejectedCreate = await request('', 'POST', templateInput({studyGroup:'duplicate',slots:[reference,reference]}));
    assert.equal(rejectedCreate.status,400);
    assert.match(rejectedCreate.body.message,/same slot/);
  }
  const edited = await request('/' + template._id, 'PATCH', {slots: meetings.filter(reference => reference.slotId !== refs()[1].slotId),updatedAt:template.updatedAt});
  assert.equal(edited.status,400,JSON.stringify(edited.body));
  assert.match(edited.body.message, /requires 2 tutorial/);
  const restored = await request('/' + template._id, 'PATCH', {slots:meetings,updatedAt:template.updatedAt});
  assert.equal(restored.status,200);
  assert.equal((await assign(restored.body)).status,200);
  const schedule = await Schedule.findOne({student:f.alice._id}).lean();
  assert.equal(schedule.assignedSlots.length,5);
  const saved = await CourseOffering.findById(f.offering._id);
  for (const reference of meetings) assert.equal(saved.slots.id(reference.slotId).assignedStudentCount,1);
  assert.equal(schedule.totalRegisteredHours,f.course.creditHours,'multiple meetings do not multiply course credits');
});

it('rejects overlapping distinct lectures and tutorials and missing required components', async () => {
  const offering = await CourseOffering.findById(f.offering._id);
  offering.slots.push({...offering.slots[0].toObject(),_id:new mongoose.Types.ObjectId(),startTime:'09:00',endTime:'10:30',room:'Other room'});
  await offering.save();
  const extra = {courseOffering:String(offering._id),slotId:String(offering.slots.at(-1)._id)};
  const clash = await request('', 'POST', templateInput({slots:[...refs(),extra]}));
  assert.equal(clash.status,400);
  assert.match(clash.body.message,/overlap/);
  offering.slots[2].day = offering.slots[1].day;
  await offering.save();
  const tutorials = await request('', 'POST', templateInput({slots:[...refs(),refs(f.offering,2)[1]]}));
  assert.equal(tutorials.status,400);
  assert.match(tutorials.body.message,/overlap/);
  const missing = await request('', 'POST', templateInput({slots:[refs()[0],refs(f.offering,2)[1]]}));
  assert.equal(missing.status,400);
  assert.match(missing.body.message,/every required/);
  assert.equal(await ScheduleTemplate.countDocuments(),0);
});

for (const missingComponents of [['lecture'], ['tutorial'], ['lab'], ['tutorial','lab'], ['lecture','tutorial','lab']]) {
  it('allows drafts but blocks publication and assignment without required ' + missingComponents.join('/') + ' slots', async () => {
    const keep = f.offering.slots.filter(slot => !missingComponents.includes(slot.componentType));
    await CourseOffering.updateOne({_id:f.offering._id},{$set:{slots:keep.map(slot=>slot.toObject())}});
    const selected = refs().filter(reference => keep.some(slot => String(slot._id) === reference.slotId));
    const created = await request('', 'POST', templateInput({slots:selected}));
    assert.equal(created.status,400,JSON.stringify(created.body));
    const draft = await request('', 'POST', templateInput({slots:selected,isPublished:false}));
    assert.equal(draft.status,201,JSON.stringify(draft.body));
    const published = await request('/' + draft.body._id,'PATCH',{isPublished:true,updatedAt:draft.body.updatedAt});
    assert.equal(published.status,400,JSON.stringify(published.body));
    assert.equal((await assign(draft.body)).status,409);
    assert.equal(await Schedule.countDocuments({student:f.alice._id}),0);
    const offering = await CourseOffering.findById(f.offering._id);
    for (const reference of selected) assert.equal(offering.slots.id(reference.slotId).assignedStudentCount,0);
  });
}
it('filters per-slot majors and rejects slots belonging to another major', async () => {
  await CourseOffering.collection.updateOne({_id:f.offering._id},{$set:{'slots.0.major':'DMET','slots.0.tutorialNumber':'99'}});
  const options = await request('/offerings'+cohortQuery());
  const slots = options.body.items.find(item=>item._id===String(f.offering._id)).slots;
  assert.ok(!slots.some(slot=>String(slot._id)===String(f.offering.slots[0]._id)));
  const rejected = await request('', 'POST', templateInput());
  assert.equal(rejected.status,400,JSON.stringify(rejected.body));
  await CourseOffering.updateOne({_id:f.offering._id},{$set:{'slots.0.major':'Both'}});
  assert.equal((await request('', 'POST', templateInput())).status,201);
});

it('shares all joint-major components across majors and retains per-major reservations', async () => {
  await CourseOffering.updateOne({_id:f.offering._id},{$set:{'slots.2.tutorialNumber':'10','slots.4.tutorialNumber':'10'}});
  const first=await createTemplate();
  const second=await createTemplate({major:'DMET',slots:refs(f.offering,2,4)});
  assert.equal(first.slots[0].slotId,second.slots[0].slotId);
  const clash=await request('/'+second._id,'PATCH',{slots:refs(),updatedAt:second.updatedAt});
  assert.equal(clash.status,200,JSON.stringify(clash.body));
  const options=await request('/offerings'+cohortQuery()+'&studyGroup=G14&templateId='+first._id);
  const slots=options.body.items.find(item=>item._id===String(f.offering._id)).slots;
  assert.equal(slots[0].reservedByOtherTemplate,false);
  assert.equal(slots[1].reservedByOtherTemplate,false);
  assert.equal(slots[2].reservedByOtherTemplate,false);
  assert.equal((await assign(first)).status,200);
  assert.equal((await assign(clash.body,f.wrongMajor,{tutorialNumber:'1'})).status,200);
  assert.ok((await CourseOffering.findById(f.offering._id)).slots.filter((slot,index)=>[0,1,3].includes(index)).every(slot=>slot.assignedStudentCount===2));
  assert.equal((await CourseOffering.findById(f.offering._id)).slots[0].assignedStudentCount,2);
});
it('allows concurrent different-major templates to share the same tutorial track', async () => {
  const results=await Promise.all(['CS','DMET'].map(major=>request('', 'POST',templateInput({major}))));
  assert.deepEqual(results.map(result=>result.status).sort(),[201,201]);
  assert.equal(await ScheduleTemplate.countDocuments(),2);
});
it('allows concurrent different-major edits selecting the same tutorial track', async () => {
  const first=await createTemplate({isPublished:false,slots:[]});
  const second=await createTemplate({major:'DMET',isPublished:false,slots:[]});
  const results=await Promise.all([first,second].map(template=>request('/'+template._id,'PATCH',{slots:refs(),isPublished:true,updatedAt:template.updatedAt})));
  assert.deepEqual(results.map(result=>result.status).sort(),[200,200]);
});
it('personalizes alternative tutorial tracks and atomically changes tutorials within the group', async () => {
  await CourseOffering.updateOne({_id:f.offering._id},{$set:{'slots.2.tutorialNumber':'10','slots.4.tutorialNumber':'10','slots.2.day':'Tuesday','slots.4.day':'Thursday'}});
  const selected=[...refs(),refs(f.offering,2,4)[1],refs(f.offering,2,4)[2]];
  const template=await createTemplate({slots:selected});
  const invalid=await assign(template,f.alice,{tutorialNumber:'99'});
  assert.equal(invalid.status,400,JSON.stringify(invalid.body));
  assert.equal(await Schedule.countDocuments(),0);
  const result=await assign(template,f.alice,{tutorialNumber:'10'});
  assert.equal(result.status,200,JSON.stringify(result.body));
  let schedule=await Schedule.findOne({student:f.alice._id}).lean();
  assert.equal(schedule.tutorialNumber,'10');
  assert.deepEqual(schedule.assignedSlots.map(slot=>String(slot.slotId)),[0,2,4].map(i=>String(f.offering.slots[i]._id)));
  assert.deepEqual((await CourseOffering.findById(f.offering._id)).slots.map(slot=>slot.assignedStudentCount),[1,0,1,0,1,0,0,0]);
  const changed=await assign(template,f.alice,{tutorialNumber:'1',expectedGroup:'G14',expectedVersion:1});
  assert.equal(changed.status,200,JSON.stringify(changed.body));
  schedule=await Schedule.findOne({student:f.alice._id}).lean();
  assert.equal(schedule.tutorialNumber,'1');
  assert.equal(schedule.version,2);
  assert.deepEqual((await CourseOffering.findById(f.offering._id)).slots.map(slot=>slot.assignedStudentCount),[1,1,0,1,0,0,0,0]);
  const students=await request('/students'+cohortQuery());
  assert.equal(students.body.items.find(student=>student._id===String(f.alice._id)).tutorialNumber,'1');
});
it('rejects a lecture overlapping any alternative tutorial track', async () => {
  await CourseOffering.updateOne({_id:f.offering._id},{$set:{'slots.2.tutorialNumber':'10','slots.2.day':'Monday','slots.2.startTime':'09:00','slots.2.endTime':'10:00'}});
  const result=await request('', 'POST',templateInput({slots:[...refs(),refs(f.offering,2)[1]]}));
  assert.equal(result.status,400,JSON.stringify(result.body));
  assert.match(result.body.message,/overlap/);
});

it('swap destinations include another tutorial in the same group and another group, with exact subjects and live slots',async()=>{
 await AcademicTerm.updateOne({_id:f.term._id},{$set:{isCurrent:true}});
 await CourseOffering.updateOne({_id:f.offering._id},{$set:{'slots.2.tutorialNumber':'10','slots.4.tutorialNumber':'10'}});
 const selected=[...refs(),refs(f.offering,2,4)[1],refs(f.offering,2,4)[2]];
 const template=await createTemplate({slots:selected});
 await createTemplate({studyGroup:'G15'});
 await createTemplate({studyGroup:'G20',term:String(f.otherTerm._id),slots:refs(f.otherOffering)});
 assert.equal((await assign(template)).status,200);
 let result=await findEligibleSwapGroups(f.alice._id);
 assert.deepEqual(result.items.map(item=>[item.studyGroup,item.tutorialNumber]),[['G14','10'],['G15','11']]);
 assert.ok(result.items.every(item=>item.assignedSlots.length===3));
 assert.ok(result.items[0].assignedSlots.filter(slot=>slot.componentType!=='lecture').every(slot=>slot.tutorialNumber==='10'));
 // Changing a catalogue slot without refreshing a template excludes stale destinations.
 await CourseOffering.updateOne({_id:f.offering._id},{$set:{'slots.6.room':'Changed'}});
 result=await findEligibleSwapGroups(f.alice._id);
 assert.deepEqual(result.items.map(item=>[item.studyGroup,item.tutorialNumber]),[['G14','10']]);
 // A different subject set never appears, even with the same term and cohort.
 await ScheduleTemplate.updateOne({studyGroup:'G14'},{$set:{courseCodes:[f.course.code,'EXTRA']}});
 assert.equal((await findEligibleSwapGroups(f.alice._id)).total,0);
});

it('retrieves only the requested cohort and rejects other majors, semesters and parent groups',async()=>{
 await CourseOffering.updateOne({_id:f.offering._id},{$set:{'slots.0.major':'Both','slots.1.major':'CS','slots.2.major':'DMET','slots.3.major':'CS','slots.4.major':'DMET'}});
 for(const [major,indices] of [['CS',[0,1,3]],['DMET',[0,2,4]]]) {
  const options=await request('/offerings?term='+f.term._id+'&major='+major+'&semester=3&studyGroup=14');
  assert.equal(options.status,200,JSON.stringify(options.body));
  const offering=options.body.items.find(item=>item._id===String(f.offering._id));
  assert.deepEqual(offering.slots.map(slot=>slot._id),indices.map(index=>String(f.offering.slots[index]._id)));
  for(const index of [major==='CS'?2:1,5,6,7]) {
   const result=await request('', 'POST',templateInput({major,isPublished:false,slots:[{courseOffering:String(f.offering._id),slotId:String(f.offering.slots[index]._id)}]}));
   assert.equal(result.status,400,JSON.stringify(result.body));
  }
 }
 const otherSemester=await request('/offerings?term='+f.term._id+'&major=CS&semester=5&studyGroup=14');
 assert.equal(otherSemester.body.items.length,0);
 assert.equal((await request('', 'POST',templateInput({semester:5}))).status,400);
 const otherTerm=await request('/offerings?term='+f.otherTerm._id+'&major=CS&semester=3&studyGroup=14');
 assert.ok(otherTerm.body.items.every(offering=>offering._id!==String(f.offering._id) && offering.slots.length===0));
});

it('uses designated offering semesters for DMET502 instead of rejecting its CS exception',async()=>{
 const course=await Course.create({code:'DMET502',name:'Computer graphics',creditHours:6,totalHours:6,lectureHours:2,tutorialHours:2,labHours:2,courseType:'core',major:'DMET',recommendedSemester:5,offeringSeason:'Winter'});
 const offering=await CourseOffering.create({course:course._id,term:f.term._id,academicYear:'2026/2027',season:'Winter',eligibleMajorGroups:[{major:'DMET',semester:5},{major:'CS',semester:7}],isPublished:true,slots:['lecture','tutorial','lab'].map((componentType,index)=>({major:'Both',componentType,groupNumber:'1',tutorialNumber:componentType==='lecture'?undefined:'1',day:'Saturday',startTime:['08:15','10:00','11:45'][index],endTime:['09:45','11:30','13:15'][index],room:'Graphics room',maxCapacity:10,assignedStudentCount:0,remainingCapacity:10}))});
 for(const [major,semester] of [['CS',7],['DMET',5]]) {
  const result=await request('/offerings?term='+f.term._id+'&major='+major+'&semester='+semester+'&studyGroup=1');
  assert.ok(result.body.items.some(item=>item._id===String(offering._id)));
  const created=await request('', 'POST',templateInput({major,semester,studyGroup:'1',courseIds:[String(course._id)],slots:offering.slots.map(slot=>({courseOffering:String(offering._id),slotId:String(slot._id)}))}));
  assert.equal(created.status,201,JSON.stringify(created.body));
 }
 for(const [major,semester] of [['CS',5],['DMET',7]]) {
  const result=await request('/offerings?term='+f.term._id+'&major='+major+'&semester='+semester+'&studyGroup=1');
  assert.ok(!result.body.items.some(item=>item._id===String(offering._id)));
 }
});

it('editing one major template does not treat another major shared-slot assignment as its own',async()=>{
 const first=await createTemplate();
 const second=await createTemplate({major:'DMET'});
 assert.equal((await assign(first)).status,200);
 const before=await Schedule.findOne({student:f.alice._id}).lean();
 const edited=await request('/'+second._id,'PATCH',{isPublished:false,slots:[],updatedAt:second.updatedAt});
 assert.equal(edited.status,200,JSON.stringify(edited.body));
 assert.deepEqual(await Schedule.findOne({student:f.alice._id}).lean(),before);
 const restored=await request('/'+second._id,'PATCH',{isPublished:true,slots:refs(),updatedAt:edited.body.updatedAt});
 assert.equal(restored.status,200,JSON.stringify(restored.body));
 assert.equal((await assign(restored.body,f.wrongMajor)).status,200);
 assert.ok((await CourseOffering.findById(f.offering._id)).slots.filter((slot,index)=>[0,1,3].includes(index)).every(slot=>slot.assignedStudentCount===2));
 assert.equal((await assign(first,f.bob)).status,409,'capacity is shared across both majors');
});

it('serializes same-major tutorial reservations while permitting different-major reservations',async()=>{
 await Course.updateOne({_id:f.course._id},{$set:{code:'EDPT201',recommendedSemester:1}});
 await CourseOffering.updateOne({_id:f.offering._id},{$set:{eligibleMajorGroups:[{major:'Both',semester:3},{major:'Both',semester:5}]}});
 const results=await Promise.all([3,5].map(semester=>request('', 'POST',templateInput({semester}))));
 assert.deepEqual(results.map(result=>result.status).sort(),[201,409]);
 const selected=results.find(result=>result.status===201).body;
 assert.match(results.find(result=>result.status===409).body.message,/already selected/);
 for(const major of ['CS','DMET']) {
  const options=await request('/offerings?term='+f.term._id+'&major='+major+'&semester='+selected.semester+'&studyGroup=14');
  const offering=options.body.items.find(item=>item._id===String(f.offering._id));
  for(const index of [1,3]) assert.equal(offering.slots.find(slot=>slot._id===String(f.offering.slots[index]._id)).reservedByOtherTemplate,major==='CS');
 }
 const joint=await request('', 'POST',templateInput({major:'DMET',semester:selected.semester}));
 assert.equal(joint.status,201,JSON.stringify(joint.body));
});
