import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { auditOfferingResources, planOfferingResourceAssignments } from '../utils/offeringResourcePlan.js';
import { offeringSlotConflictError } from '../utils/offeringConflicts.js';
import { offeringSlotConflictError as clientConflict } from '../../client/src/utils/offeringConflicts.js';
import { createCourseOffering, updateCourseOffering } from '../controllers/courseOfferingController.js';
import Instructor from '../models/Instructors.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import AcademicTerm from '../models/AcademicTerm.js';

const people = [
  { _id: '1'.repeat(24), fullName: 'Dr. One', name: 'One', email: 'one@guc.edu.eg', role: 'Lecturer' },
  { _id: '2'.repeat(24), fullName: 'Tutor One', name: 'Tutor One', email: 'tutor@guc.edu.eg', role: 'Instructor' },
];
const slot = (extra = {}) => ({ _id: 'a'.repeat(24), componentType: 'lecture', major: 'CS', groupNumber: '1',
  day: 'Monday', startTime: '08:15', endTime: '09:45', room: 'Room 1', instructor: 'Dr. One',
  maxCapacity: 30, assignedStudentCount: 5, remainingCapacity: 25, ...extra });
const offering = (number, extra = {}) => ({ _id: String(number).repeat(24), term: 'term1', assignedInstructors: people.map(p => p._id), slots: [slot()], ...extra });

test('resource checks normalize names and rooms consistently in browser and server', () => {
  for (const check of [offeringSlotConflictError, clientConflict]) {
    assert.match(check([slot()], [slot({ instructor: ' dr.   ONE ', room: 'Elsewhere', groupNumber: '2' })]), /instructor/);
    assert.match(check([slot()], [slot({ instructor: 'Other', room: ' ROOM  1 ', groupNumber: '2' })]), /room/);
    assert.equal(check([slot()], [slot({ startTime: '09:45', endTime: '11:15' })]), null);
    assert.match(check([slot({ instructorKey: 'staff1' })], [slot({ instructor: 'one@guc.edu.eg', instructorKey: 'staff1', room: 'Other', groupNumber: '2' })]), /instructor/);
  }
});

test('resource planning adds only needed staff and preserves slot identities, timings and capacities', () => {
  const rows = [offering(3), offering(4, { slots: [slot({ _id: 'b'.repeat(24), instructor: 'one@guc.edu.eg' })] })];
  assert.equal(auditOfferingResources(rows, people).instructorConflicts, 1);
  const result = planOfferingResourceAssignments(rows, people);
  assert.equal(result.newInstructors.length, 1);
  assert.equal(result.newInstructors[0].role, 'Lecturer');
  assert.equal(result.roomChanges.length, 1);
  assert.deepEqual(result.audit, { instructorConflicts: 0, roomConflicts: 0, unresolvedInstructors: 0, slots: 2 });
  for (const row of result.offerings) {
    const old = rows.find(r => r._id === row._id);
    const { instructor: _i, room: _r, ...saved } = row.slots[0];
    const { instructor: _oi, room: _or, ...original } = old.slots[0];
    assert.deepEqual(saved, original);
    assert(row.assignedInstructors.some(id => result.instructors.find(p => p._id === id)?.role === 'Lecturer'));
    assert(row.assignedInstructors.some(id => result.instructors.find(p => p._id === id)?.role === 'Instructor'));
  }
  const repeated = planOfferingResourceAssignments(result.offerings, [...result.instructors].reverse());
  assert.equal(repeated.newInstructors.length, 0);
  assert.deepEqual(repeated.offerings, result.offerings);
});

test('non-overlapping slots and different terms reuse staff and rooms', () => {
  const rows = [offering(3), offering(4, { slots: [slot({ startTime: '09:45', endTime: '11:15' })] }), offering(5, { term: 'term2' })];
  const result = planOfferingResourceAssignments(rows, people);
  assert.equal(result.newInstructors.length, 0); assert.equal(result.roomChanges.length, 0);
  assert.equal(result.audit.instructorConflicts, 0);
});

test('lecture and practical staff are assigned their correct roles and unknown names are repaired', () => {
  const result = planOfferingResourceAssignments([offering(3, { slots: [slot({ componentType: 'tutorial', instructor: 'Unknown' })] })], people);
  assert.equal(result.offerings[0].slots[0].instructor, 'Tutor One');
  assert.equal(result.audit.unresolvedInstructors, 0);
});

test('create and update serialize instructor reservations and resolve staff aliases across offerings', { timeout: 60000 }, async () => {
  const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  try {
    await mongoose.connect(db.getUri());
    await Promise.all([CourseOffering.init(), Instructor.init()]);
    const now = Date.now(), day = 86400000;
    const term = await AcademicTerm.create({ name: 'Resources', academicYear: '2026/2027', season: 'Winter',
      termStartDate: new Date(now - day), termEndDate: new Date(now + 60 * day), teachingStartDate: new Date(now), teachingEndDate: new Date(now + 59 * day),
      advisingDeadline: new Date(now + 30 * day), normalStudentSwapDeadline: new Date(now + 30 * day) });
    await Instructor.create(people);
    const courses = await Course.create(['MATH 301', 'CSEN 501'].map(code => ({ code, name: code, creditHours: 2, totalHours: 2,
      lectureHours: 2, courseType: 'core', major: 'Both', offeringSeason: 'Winter' })));
    const run = async (handler, body, id) => {
      const res = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
      await handler({ body, params: { id } }, res); return res;
    };
    const payload = (course, index) => {
      const { _id: _slotId, ...details } = slot({ major: 'Both', room: `Room ${index}`, groupNumber: String(index + 1),
        instructor: index ? 'one@guc.edu.eg' : ' Dr.   ONE ', assignedStudentCount: 0, remainingCapacity: 30 });
      return { course: course.id, term: term.id, assignedInstructors: [people[0]._id], slots: [details] };
    };
    const parallel = await Promise.all(courses.map((course, index) => run(createCourseOffering, payload(course, index))));
    assert.deepEqual(parallel.map(res => res.code).sort(), [201, 400]);
    assert.match(parallel.find(res => res.code === 400).data.message, /instructor/);
    const loserIndex = parallel.findIndex(res => res.code === 400);
    const second = await run(createCourseOffering, { ...payload(courses[loserIndex], loserIndex), slots: payload(courses[loserIndex], loserIndex).slots.map(s => ({ ...s, day: 'Wednesday' })) });
    assert.equal(second.code, 201, JSON.stringify(second.data));
    const saved = await CourseOffering.find().lean();
    const updates = await Promise.all(saved.map(row => run(updateCourseOffering, { slots: row.slots.map(s => ({ ...s, day: 'Tuesday' })) }, String(row._id))));
    assert.deepEqual(updates.map(res => res.code).sort(), [200, 400]);
    assert.equal(auditOfferingResources(await CourseOffering.find().lean(), people).instructorConflicts, 0);
  } finally { await mongoose.disconnect(); await db.stop(); }
});
