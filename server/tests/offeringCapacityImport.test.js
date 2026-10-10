import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import AcademicTerm from '../models/AcademicTerm.js';
import { capacitySlots, createCourseOffering, updateCourseOffering } from '../controllers/courseOfferingController.js';
import { importCourses } from '../services/courseCatalogueService.js';

test('initial counts are validated and existing assignment counts cannot be forged or removed', () => {
  const old = [{ _id: 'existing', maxCapacity: 10, assignedStudentCount: 4 }];
  assert.throws(() => capacitySlots([{ maxCapacity: 10, assignedStudentCount: 99 }]));
  assert.throws(() => capacitySlots([{ maxCapacity: 25, assignedStudentCount: 20 }]), { status: 400 });
  assert.equal(capacitySlots([{ maxCapacity: 25, assignedStudentCount: 0 }])[0].remainingCapacity, 25);
  assert.equal(capacitySlots([{ maxCapacity: 25 }])[0].assignedStudentCount, 0);
  const slot = capacitySlots([{ _id: 'existing', maxCapacity: 8, assignedStudentCount: 0 }], old)[0];
  assert.equal(slot.assignedStudentCount, 4);
  assert.equal(slot.remainingCapacity, 4);
  assert.throws(() => capacitySlots([{ _id: 'existing', maxCapacity: 3 }], old));
  assert.throws(() => capacitySlots([], old));
  assert.throws(() => capacitySlots([{ maxCapacity: -1 }]));
  assert.throws(() => capacitySlots([{ maxCapacity: 1.5 }]));
  assert.throws(() => capacitySlots([{ _id: 'missing', maxCapacity: 5 }], old));
});

test('isolated offering updates and CSV preview/import preserve data', { timeout: 120000 }, async () => {
  const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  try {
    await mongoose.connect(db.getUri());
    await Promise.all([Course.init(), CourseOffering.init(), AcademicTerm.init()]);
    const csv = codes => Buffer.from('code,name,creditHours,courseType,recommendedSemester,offeringSeason,prerequisites\n' + codes.map(code => `${code},Test,3,core,1,Winter,`).join('\n'));
    const preview = await importCourses(csv(['CS1', 'CS2']), { preview: true });
    assert.equal(preview.count, 2);
    assert.equal(await Course.countDocuments(), 0);
    const dependencyCsv = Buffer.from('code,name,creditHours,courseType,recommendedSemester,offeringSeason,prerequisites\nP1,Prerequisite,3,core,1,Winter,\nP2,Dependent,3,core,1,Winter,P1');
    assert.deepEqual((await importCourses(dependencyCsv, { preview: true })).items[1].prerequisiteCodes, ['P1']);
    await assert.rejects(importCourses(Buffer.from('code,name\nINVALID')), /Invalid CSV/);
    await assert.rejects(importCourses(csv(['CS1', ' cs1 ']), { preview: true }), /Validation failed/);
    await importCourses(csv(['CS1']));
    assert.deepEqual(await importCourses(csv(['CS2', 'CS1'])), { success: true, count: 2, created: 1, updated: 1 });
    assert.equal(await Course.countDocuments(), 2);
    const termData = { academicYear: '2026/2027', season: 'Winter', termStartDate: new Date(), termEndDate: new Date(), teachingStartDate: new Date(), teachingEndDate: new Date(), advisingDeadline: new Date(), normalStudentSwapDeadline: new Date() };
    const term = await AcademicTerm.create({ ...termData, name: 'Winter1' });
    const term2 = await AcademicTerm.create({ ...termData, name: 'Winter2' });
    const course = await Course.findOne();
    const slot = { major: 'Both', componentType: 'lecture', groupNumber: '1', day: 'Sunday', startTime: '08:00', endTime: '09:00', room: 'A', maxCapacity: 10, assignedStudentCount: 0 };
    const run = async (handler, body, id) => {
      const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(data) { this.data = data; return this; } };
      await handler({ body, params: { id } }, res); return res;
    };
    const body = { course: course.id, term: term.id, academicYear: term.academicYear, season: 'Winter', slots: [slot] };
    const first = await run(createCourseOffering, body);
    assert.equal(first.statusCode, 201);
    assert.equal(first.data.slots[0].remainingCapacity, 10);
    assert.equal((await run(createCourseOffering, body)).statusCode, 409);
    assert.equal((await run(createCourseOffering, { ...body, term: term2.id })).statusCode, 201);
    await CourseOffering.updateOne({ _id: first.data._id }, { $set: { 'slots.0.assignedStudentCount': 3, 'slots.0.remainingCapacity': 7 } });
    assert.equal((await run(updateCourseOffering, { term: term2.id }, first.data.id)).statusCode, 409);
    const current = await CourseOffering.findById(first.data._id);
    const edited = { ...current.slots[0].toObject(), maxCapacity: 8, assignedStudentCount: 0 };
    const update = await run(updateCourseOffering, { slots: [edited], updatedAt: current.updatedAt }, current.id);
    assert.equal(update.statusCode, 200);
    assert.equal(update.data.slots[0].assignedStudentCount, 3);
    assert.equal(update.data.slots[0].remainingCapacity, 5);
    assert.equal((await run(updateCourseOffering, { slots: [edited], updatedAt: current.updatedAt }, current.id)).statusCode, 409);
    assert.equal((await run(updateCourseOffering, { slots: [{ ...edited, maxCapacity: 2 }] }, current.id)).statusCode, 400);
    const fresh = await CourseOffering.findById(current.id);
    const simultaneous = await Promise.all([8, 9].map(maxCapacity => run(updateCourseOffering, { slots: [{ ...edited, maxCapacity }], updatedAt: fresh.updatedAt }, current.id)));
    assert.deepEqual(simultaneous.map(result => result.statusCode).sort(), [200, 409]);
  } finally { await mongoose.disconnect(); await db.stop(); }
});
