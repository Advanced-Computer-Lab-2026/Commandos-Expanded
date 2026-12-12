import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import app from '../server.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import User from '../models/User.js';
import { projectAcademicFuture } from '../../client/src/utils/academicFutureProjection.js';

test('both student roles can simulate their own coursework without altering registrations', async t => {
  const database = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await database.stop(); });
  await mongoose.connect(database.getUri());
  process.env.JWT_SECRET = 'academic-future-simulator-test';
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));

  const request = (user, query = '') => fetch(`http://127.0.0.1:${server.address().port}/api/student-portal/me/future-simulator${query}`, {
    headers: user ? { Authorization: `Bearer ${jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET)}` } : {},
  });
  const makeCourse = (code, fields = {}) => Course.create({
    code, name: code, creditHours: 4, totalHours: 4, courseType: 'core', offeringSeason: 'Both', ...fields,
  });
  const old = await makeCourse('PRE 100');
  const foundation = await makeCourse('BASE 101', { prerequisites: [old._id] });
  const advanced = await makeCourse('ADV 202', { offeringSeason: 'Spring', prerequisiteCodes: ['BASE101'] });
  const elective = await makeCourse('OPT 300', { offeringSeason: 'Spring', courseType: 'elective', creditHours: 24 });
  const differentMajor = await makeCourse('DMET 400', { major: 'DMET' });

  const makeUser = (name, role, fields = {}) => User.create({
    email: `${name}@${role.endsWith('Student') ? 'student.' : ''}guc.edu.eg`, fullName: name, password: 'test-only',
    role, major: 'CS', currentSemester: 8, ...fields,
  });
  const student = await makeUser('student', 'Advising Student', { completedCourses: [{ course: old._id, grade: 'A' }] });
  const other = await makeUser('other', 'Normal Student');
  const advisor = await makeUser('advisor', 'Advisor');
  const makeTerm = (season, start, end, isCurrent = false) => AcademicTerm.create({ name: season, season,
    academicYear: '2026/2027', termStartDate: start, termEndDate: end, teachingStartDate: start,
    teachingEndDate: end, advisingDeadline: end, normalStudentSwapDeadline: end, isCurrent,
  });
  const current = await makeTerm('Winter', '2026-09-01', '2027-01-31', true);
  const spring = await makeTerm('Spring', '2027-02-01', '2027-06-20');
  await CourseOffering.create({ course: advanced._id, term: spring._id, academicYear: spring.academicYear,
    season: spring.season, isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 10 }] });
  const schedule = await Schedule.create({ student: student._id, term: current._id, scheduleType: 'Advising',
    status: 'Processed', selectedCourses: [{ course: foundation._id, creditHours: 4 }], allowedCreditHours: 24 });

  assert.equal((await request()).status, 401);
  assert.equal((await request(advisor)).status, 403);
  const otherResponse = await request(other, `?studentId=${student._id}`);
  assert.equal(otherResponse.status, 200);
  const otherContext = await otherResponse.json();
  assert.equal(otherContext.courses.find(course => course.key === 'BASE101').registered, false);
  assert.deepEqual(otherContext.passedKeys, []);

  const response = await request(student);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const context = await response.json();
  assert.deepEqual(context.passedKeys, ['PRE100']);
  assert.equal(context.courses.some(course => course.code === differentMajor.code), false);

  const baseline = projectAcademicFuture(context);
  assert.equal(baseline.timeline[0].credits, 4);
  assert.equal(baseline.timeline[1].courses[0].source, 'Published');
  assert.equal(baseline.timeline[1].endDate, '2027-06-20T00:00:00.000Z');
  assert.equal(baseline.graduationTermIndex, 1);

  const postponed = projectAcademicFuture(context, { BASE101: { mode: 'postpone', termIndex: 1 } });
  assert.equal(postponed.timeline[0].credits, 0);
  assert.deepEqual(postponed.timeline[1].courses.map(course => course.key), ['BASE101']);
  assert.equal(postponed.graduationTermIndex, -1);
  assert.match(postponed.unplaced.find(course => course.key === 'ADV202').reason, /earlier term/);
  assert.equal(postponed.timeline[4].courses.length, 0);

  const conflicting = projectAcademicFuture(context, {
    BASE101: { mode: 'postpone', termIndex: 1 }, ADV202: { mode: 'take', termIndex: 1 },
  });
  assert.equal(conflicting.graduationTermIndex, -1);
  assert.match(conflicting.unplaced[0].reason, /earlier term/);

  const dropped = projectAcademicFuture(context, { BASE101: { mode: 'drop' } });
  assert.equal(dropped.requiredUnplaced, 2);
  assert.match(dropped.unplaced.find(course => course.key === 'BASE101').reason, /still required/);

  const taking = projectAcademicFuture(context, { OPT300: { mode: 'take', termIndex: 1 } });
  assert.equal(taking.timeline[1].credits, advanced.creditHours);
  assert.match(taking.unplaced.find(course => course.key === 'OPT300').reason, /credit limit/);
  assert.equal(taking.graduationTermIndex, 1);
  const postponedElective = projectAcademicFuture(context, { OPT300: { mode: 'postpone', termIndex: 2 } });
  assert.ok(postponedElective.timeline[4].courses.some(course => course.key === 'OPT300'));

  const persisted = await Schedule.findById(schedule._id).lean();
  assert.equal(persisted.selectedCourses.length, 1);
  assert.equal(String(persisted.selectedCourses[0].course), String(foundation._id));
  assert.deepEqual(persisted.updatedAt, schedule.updatedAt);

  const save = (user, body) => fetch(`http://127.0.0.1:${server.address().port}/api/student-portal/me/future-simulator/scenario`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json',
      ...(user ? { Authorization: `Bearer ${jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET)}` } : {}) },
    body: JSON.stringify(body),
  });
  const termKey = context.terms[0].key;
  const addElective = { termKey, expectedVersion: 0, action: { kind: 'edit', courseKey: 'OPT300', edit: { mode: 'take', termIndex: 4 } } };
  assert.equal((await save(null, addElective)).status, 401);
  assert.equal((await save(advisor, addElective)).status, 403);
  const savedResponse = await save(student, addElective);
  assert.equal(savedResponse.status, 200);
  const saved = await savedResponse.json();
  assert.equal(saved.version, 1);
  assert.deepEqual(saved.edits.OPT300, { mode: 'take', termIndex: 4 });
  assert.deepEqual(saved.previousEdits, {});
  const restored = await (await request(student)).json();
  assert.deepEqual(restored.savedScenario, saved);
  assert.equal((await (await request(other)).json()).savedScenario.version, 0);
  assert.equal((await save(student, addElective)).status, 409, 'stale sessions cannot overwrite the saved plan');

  const overAllowance = await save(student, { ...addElective, expectedVersion: 1,
    action: { kind: 'edit', courseKey: 'OPT300', edit: { mode: 'take', termIndex: 1 } } });
  assert.equal(overAllowance.status, 400);
  assert.match((await overAllowance.json()).message, /exceeding its allowance/);
  const invalidPrerequisite = await save(student, { ...addElective, expectedVersion: 1,
    action: { kind: 'edit', courseKey: 'BASE101', edit: { mode: 'take', termIndex: 1 } } });
  assert.equal(invalidPrerequisite.status, 400);
  assert.match((await invalidPrerequisite.json()).message, /earlier term/);
  assert.deepEqual((await (await request(student)).json()).savedScenario, saved, 'rejected changes are not saved');

  const undo = await save(student, { termKey, expectedVersion: 1, action: { kind: 'undo', courseKey: 'OPT300' } });
  const undone = await undo.json();
  assert.equal(undone.version, 2);
  assert.deepEqual(undone.edits, {});
  assert.deepEqual(undone.previousEdits, saved.edits);
  const reset = await save(student, { termKey, expectedVersion: 2, action: { kind: 'reset' } });
  assert.deepEqual(await reset.json(), { edits: {}, previousEdits: null, version: 3 });

  const normalSave = await save(other, { termKey, expectedVersion: 0, action: { kind: 'edit', courseKey: 'BASE101', edit: { mode: 'drop' } } });
  assert.equal(normalSave.status, 200);
  assert.deepEqual((await (await request(other)).json()).savedScenario.edits, { BASE101: { mode: 'drop' } });
  assert.equal((await (await request(student)).json()).savedScenario.version, 3);
  assert.deepEqual((await Schedule.findById(schedule._id).lean()).updatedAt, schedule.updatedAt, 'simulator saves never change registrations');
});
