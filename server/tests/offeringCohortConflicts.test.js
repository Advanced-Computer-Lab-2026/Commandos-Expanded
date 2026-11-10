import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import { createCourseOffering, updateCourseOffering } from '../controllers/courseOfferingController.js';
import { offeringSlotConflictError } from '../utils/offeringConflicts.js';
import { defaultOfferingGroups } from '../utils/offeringValidation.js';

const slot = (type, extras = {}) => ({ componentType: type, major: 'Both', groupNumber: '1', tutorialNumber: type === 'lecture' ? undefined : '1',
  day: 'Monday', startTime: '08:00', endTime: '09:00', room: type, instructor: type, maxCapacity: 20, ...extras });
test('curriculum cohort conflicts allow different semesters, majors, groups and adjacent times', () => {
  const groups = defaultOfferingGroups({ code: 'CSEN 503' });
  const other = { ...slot('lecture'), eligibleMajorGroups: defaultOfferingGroups({ code: 'CSEN 501' }) };
  assert.match(offeringSlotConflictError([slot('tutorial', { groupNumber: 'G01' })], [other], groups), /semester 5/);
  assert.equal(offeringSlotConflictError([slot('tutorial')], [{ ...other, eligibleMajorGroups: defaultOfferingGroups({ code: 'MATH 301' }) }], groups), null);
  assert.equal(offeringSlotConflictError([slot('tutorial', { groupNumber: '2' })], [other], groups), null);
  assert.equal(offeringSlotConflictError([slot('tutorial', { startTime: '09:00', endTime: '10:00' })], [other], groups), null);
  assert.equal(offeringSlotConflictError([slot('tutorial')], [{ ...other, eligibleMajorGroups: [{ major: 'DMET', semester: 5 }] }], [{ major: 'CS', semester: 5 }]), null);
  assert.match(offeringSlotConflictError([slot('tutorial', { startTime: '08:30', endTime: '09:30' })], [other], groups), /overlapping/);
  const graphics = defaultOfferingGroups({ code: 'DMET 502' });
  assert.match(offeringSlotConflictError([slot('tutorial')], [other], graphics), /semester 5/);
  assert.equal(offeringSlotConflictError([slot('tutorial')], [{ ...other, eligibleMajorGroups: [{ major: 'CS', semester: 5 }] }], graphics), null);
});

test('create and update offerings reject cross-course cohort clashes without saving changes', { timeout: 30000 }, async () => {
  const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  try {
    await mongoose.connect(db.getUri());
    const now = Date.now(), day = 86400000;
    const term = await AcademicTerm.create({ name: 'Conflict term', academicYear: '2026/2027', season: 'Winter',
      termStartDate: new Date(now - day), termEndDate: new Date(now + 60 * day), teachingStartDate: new Date(now), teachingEndDate: new Date(now + 59 * day),
      advisingDeadline: new Date(now + 30 * day), normalStudentSwapDeadline: new Date(now + 30 * day) });
    const courses = await Course.create(['CSEN 501', 'CSEN 503', 'MATH 301'].map(code => ({ code, name: code, creditHours: 4, totalHours: 4,
      lectureHours: 2, tutorialHours: 2, courseType: 'core', major: 'Both', offeringSeason: 'Winter' })));
    const run = async (handler, body, id) => {
      const res = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
      await handler({ body, params: { id } }, res); return res;
    };
    const first = await run(createCourseOffering, { course: courses[0].id, term: term.id, slots: [slot('lecture')] });
    assert.equal(first.code, 201, JSON.stringify(first.data));
    const blocked = await run(createCourseOffering, { course: courses[1].id, term: term.id, slots: [slot('tutorial')] });
    assert.equal(blocked.code, 400); assert.match(blocked.data.message, /semester 5.*CSEN 501/);
    assert.equal(await CourseOffering.countDocuments(), 1);
    const allowed = await run(createCourseOffering, { course: courses[2].id, term: term.id, slots: [slot('tutorial', { room: 'Math room', instructor: 'Math instructor' })] });
    assert.equal(allowed.code, 201, JSON.stringify(allowed.data));
    const second = await run(createCourseOffering, { course: courses[1].id, term: term.id, slots: [slot('tutorial', { day: 'Tuesday' })] });
    assert.equal(second.code, 201, JSON.stringify(second.data));
    const before = await CourseOffering.findById(second.data._id).lean();
    const edited = await run(updateCourseOffering, { slots: before.slots.map(s => ({ ...s, day: 'Monday' })) }, second.data.id);
    assert.equal(edited.code, 400); assert.match(edited.data.message, /semester 5/);
    assert.deepEqual(await CourseOffering.findById(second.data._id).lean(), before);
  } finally { await mongoose.disconnect(); await db.stop(); }
});
