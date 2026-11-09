import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import { updateCourseOffering, deleteCourseOffering } from '../controllers/courseOfferingController.js';

test('offering edits preserve schedule/template references and validate term-only moves', async () => {
  const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  try {
    await mongoose.connect(db.getUri());
    await Promise.all([Course.init(), CourseOffering.init(), AcademicTerm.init(), ScheduleTemplate.init()]);
    const dates = { academicYear: '2026/2027', season: 'Winter', termStartDate: new Date(), termEndDate: new Date(), teachingStartDate: new Date(), teachingEndDate: new Date(), advisingDeadline: new Date(), normalStudentSwapDeadline: new Date() };
    const a = await AcademicTerm.create({ ...dates, name: 'Winter A' });
    const b = await AcademicTerm.create({ ...dates, name: 'Winter B' });
    const courses = await Promise.all(['C1', 'C2', 'C3', 'C4'].map(code => Course.create({ code, name: code, creditHours: 6, totalHours: 6, lectureHours: 2, tutorialHours: 2, labHours: 2, courseType: 'core', major: 'Both', recommendedSemester: 1, offeringSeason: 'Winter' })));
    const make = (course, term, room) => CourseOffering.create({ course, term: term._id, academicYear: term.academicYear, season: term.season, eligibleMajorGroups: [{ major: 'Both', semester: 1 }], slots: [{ componentType: 'tutorial', groupNumber: '1', tutorialNumber: String(course).slice(-6), day: 'Sunday', startTime: '08:30', endTime: '10:00', room, maxCapacity: 25, assignedStudentCount: 0, remainingCapacity: 25 }] });
    const run = async (offering, body, handler = updateCourseOffering) => {
      const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(data) { this.data = data; return this; } };
      await handler({ params: { id: offering.id }, body }, res);
      return res;
    };
    const moving = await make(courses[0]._id, a, 'Collision room');
    await make(courses[1]._id, b, 'Collision room');
    assert.equal((await run(moving, { term: b.id })).statusCode, 400);
    assert.equal(String((await CourseOffering.findById(moving.id)).term), a.id);
    const templated = await make(courses[2]._id, a, 'Template room');
    const original = templated.slots[0].toObject();
    await ScheduleTemplate.create({ term: a._id, major: 'CS', semester: 1, studyGroup: 'G1', isPublished: true, slots: [{ ...original, course: courses[2]._id, courseOffering: templated._id, slotId: original._id }] });
    assert.equal((await run(templated, { term: b.id })).statusCode, 409);
    assert.equal((await run(templated, { slots: [{ ...original, componentType: 'lab' }] })).statusCode, 200);
    assert.equal((await run(templated, { slots: [] })).statusCode, 409);
    const scheduled = await make(courses[3]._id, a, 'Student room');
    const meeting = scheduled.slots[0].toObject();
    await Schedule.collection.insertOne({ term: a._id, student: new mongoose.Types.ObjectId(), scheduleType: 'Standard', status: 'Processed', assignedSlots: [{ ...meeting, course: courses[3]._id, courseOffering: scheduled._id, slotId: meeting._id }] });
    // References protect meetings even if a legacy counter is zero.
    assert.equal((await run(scheduled, { slots: [{ ...meeting, componentType: 'lab' }] })).statusCode, 200);
    assert.equal((await run(scheduled, { slots: [{ ...meeting, room: 'Changed room' }] })).statusCode, 200);
    assert.equal((await ScheduleTemplate.findOne({ studyGroup: 'G1' })).slots[0].componentType, 'lab');
    const propagated = await Schedule.collection.findOne({ 'assignedSlots.courseOffering': scheduled._id });
    assert.equal(propagated.assignedSlots[0].room, 'Changed room');
    // Different rooms still conflict for the student; reject and roll back all writes.
    await Schedule.collection.updateOne({ _id: propagated._id }, { $push: { assignedSlots: { course: courses[0]._id, courseOffering: moving._id, slotId: moving.slots[0]._id, componentType: 'tutorial', day: 'Monday', startTime: '08:30', endTime: '10:00', room: 'Other room' } } });
    const collision = await run(scheduled, { slots: [{ ...meeting, day: 'Monday' }] });
    assert.equal(collision.statusCode, 400);
    assert.equal((await CourseOffering.findById(scheduled.id)).slots[0].day, 'Sunday');
    assert.equal((await Schedule.collection.findOne({ _id: propagated._id })).assignedSlots[0].room, 'Changed room');
    const capacity = await run(scheduled, { slots: [{ ...meeting, maxCapacity: 30 }] });
    assert.equal(capacity.statusCode, 200);
    assert.equal(capacity.data.slots[0].remainingCapacity, 30);
    const untouched = await Schedule.collection.findOne({ 'assignedSlots.courseOffering': scheduled._id });
    assert.equal(untouched.assignedSlots[0].componentType, 'tutorial');
    assert.equal(untouched.assignedSlots[0].room, 'Student room');
    await Schedule.collection.updateOne({ _id: propagated._id }, { $pull: { assignedSlots: { courseOffering: moving._id } } });
    const unreferenced = await CourseOffering.findById(moving.id);
    assert.equal((await run(unreferenced, { slots: [{ ...unreferenced.slots[0].toObject(), room: 'Free room', componentType: 'lab' }], term: b.id })).statusCode, 200);
    assert.equal((await run(templated, {}, deleteCourseOffering)).statusCode, 409);
    assert.equal((await run(scheduled, {}, deleteCourseOffering)).statusCode, 409);
    assert.ok(await CourseOffering.findById(templated.id));
    assert.ok(await CourseOffering.findById(scheduled.id));
    await CourseOffering.collection.updateOne({ _id: moving._id }, { $set: { 'slots.0.major': 'DMET', 'slots.0.tutorialNumber': 'Legacy' } });
    assert.equal((await run(moving, {}, deleteCourseOffering)).statusCode, 200);
    assert.equal(await CourseOffering.findById(moving.id), null);
    const universalCourse = await Course.create({ code: 'EDPT201', name: 'Universal', creditHours: 2, totalHours: 2, lectureHours: 2, tutorialHours: 2, courseType: 'core', major: 'Both', recommendedSemester: 1, offeringSeason: 'All' });
    const universal = await make(universalCourse._id, a, 'Universal room');
    // Valid universal eligibility changes persist; referenced cohorts cannot be removed.
    const changed = await run(universal, { eligibleMajorGroups: [{ major: 'MET', semester: 3 }, { major: 'DMET', semester: 3 }] });
    assert.equal(changed.statusCode, 200);
    assert.deepEqual(changed.data.eligibleMajorGroups.map(group => group.major), ['CS', 'DMET']);
    const universalSlot = changed.data.slots[0].toObject();
    await Schedule.collection.insertOne({ term: a._id, student: new mongoose.Types.ObjectId(), scheduleType: 'Standard', status: 'Processed', assignedSlots: [{ ...universalSlot, course: universalCourse._id, courseOffering: universal._id, slotId: universalSlot._id }] });
    assert.equal((await run(universal, { eligibleMajorGroups: [{ major: 'Both', semester: 5 }] })).statusCode, 409);
    assert.deepEqual((await CourseOffering.findById(universal.id)).eligibleMajorGroups.map(group => group.semester), [3, 3]);
    assert.equal((await run(universal, { isPublished: true })).statusCode, 200);
    assert.equal((await run(universal, { isPublished: false })).statusCode, 400);
    assert.equal((await CourseOffering.findById(universal.id)).isPublished, true);
    assert.equal((await run(universal, {}, deleteCourseOffering)).statusCode, 409);
  } finally { await mongoose.disconnect(); await db.stop(); }
});
