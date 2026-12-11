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
  assert.equal(postponed.graduationTermIndex, 4);
  assert.equal(postponed.timeline[4].courses[0].source, 'Projected');

  const conflicting = projectAcademicFuture(context, {
    BASE101: { mode: 'postpone', termIndex: 1 }, ADV202: { mode: 'take', termIndex: 1 },
  });
  assert.equal(conflicting.graduationTermIndex, -1);
  assert.match(conflicting.unplaced[0].reason, /earlier term/);

  const dropped = projectAcademicFuture(context, { BASE101: { mode: 'drop' } });
  assert.equal(dropped.requiredUnplaced, 2);
  assert.match(dropped.unplaced.find(course => course.key === 'BASE101').reason, /still required/);

  const taking = projectAcademicFuture(context, { OPT300: { mode: 'take', termIndex: 1 } });
  assert.equal(taking.timeline[1].credits, elective.creditHours);
  assert.equal(taking.graduationTermIndex, 4);
  const postponedElective = projectAcademicFuture(context, { OPT300: { mode: 'postpone', termIndex: 2 } });
  assert.ok(postponedElective.timeline[4].courses.some(course => course.key === 'OPT300'));

  const persisted = await Schedule.findById(schedule._id).lean();
  assert.equal(persisted.selectedCourses.length, 1);
  assert.equal(String(persisted.selectedCourses[0].course), String(foundation._id));
  assert.deepEqual(persisted.updatedAt, schedule.updatedAt);
});
