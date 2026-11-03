import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp } from './helpers/testApp.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import Instructor from '../models/Instructors.js';
import Schedule from '../models/Schedule.js';
import User from '../models/User.js';
import { replicateTerm } from '../services/termReplicationService.js';
import jwt from 'jsonwebtoken';

const JWT_SECRET = 'test-secret';

test('term replication API - unauthorized users cannot execute replication', async () => {
  const { call, stop } = await startTestApp();
  try {
    const res = await call('POST', '/term-replication/replicate', null, {
      sourceAcademicYear: '2026/2027',
      sourceSeason: 'Winter',
      targetTermId: '60d0fe57a5f88c6a5c3d3a01',
    });
    assert.equal(res.status, 401);

    const coordinator = await User.create({
      fullName: 'Test Coordinator',
      email: 'coordinator@guc.edu.eg',
      password: 'hashed',
      role: 'Coordinator',
    });
    const forbidden = await call('GET', '/term-replication/options', coordinator);
    assert.equal(forbidden.status, 403);
  } finally {
    await stop();
  }
});

test('term replication API - invalid season is rejected', async () => {
  const { call, stop } = await startTestApp();
  try {
    const admin = await User.create({ fullName: 'Test Admin', email: 'admin@guc.edu.eg', password: 'hashed', role: 'Administrator' });
    const token = jwt.sign({ id: admin._id }, JWT_SECRET);
    const res = await call('POST', '/term-replication/replicate', admin, {
      sourceAcademicYear: '2026/2027',
      sourceSeason: 'Fall',
      targetTermId: '60d0fe57a5f88c6a5c3d3a01',
    });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /Invalid source season/);
  } finally {
    await stop();
  }
});

test('term replication API - source term not found returns 404', async () => {
  const { call, stop } = await startTestApp();
  try {
    const admin = await User.create({ fullName: 'Test Admin', email: 'admin@guc.edu.eg', password: 'hashed', role: 'Administrator' });
    const token = jwt.sign({ id: admin._id }, JWT_SECRET);
    const res = await call('POST', '/term-replication/replicate', admin, {
      sourceAcademicYear: '2099/2100',
      sourceSeason: 'Winter',
      targetTermId: '60d0fe57a5f88c6a5c3d3a01',
    });
    assert.equal(res.status, 404);
    assert.match(res.body.message, /No academic term found/);
  } finally {
    await stop();
  }
});

test('term replication API - target term not found returns 404', async () => {
  const { call, stop } = await startTestApp();
  try {
    const admin = await User.create({ fullName: 'Test Admin', email: 'admin@guc.edu.eg', password: 'hashed', role: 'Administrator' });
    const token = jwt.sign({ id: admin._id }, JWT_SECRET);
    const term = await AcademicTerm.create({ name: 'Test', academicYear: '2026/2027', season: 'Winter', termStartDate: new Date(), termEndDate: new Date(Date.now() + 86400000), teachingStartDate: new Date(), teachingEndDate: new Date(Date.now() + 86400000), advisingDeadline: new Date(Date.now() + 86400000), normalStudentSwapDeadline: new Date(Date.now() + 86400000) });
    const res = await call('POST', '/term-replication/replicate', admin, {
      sourceAcademicYear: '2026/2027',
      sourceSeason: 'Winter',
      targetTermId: '60d0fe57a5f88c6a5c3d3a01',
    });
    assert.equal(res.status, 404);
    assert.match(res.body.message, /Target academic term not found/);
  } finally {
    await stop();
  }
});

test('term replication API - source and target terms must be different', async () => {
  const { call, stop } = await startTestApp();
  try {
    const admin = await User.create({ fullName: 'Test Admin', email: 'admin@guc.edu.eg', password: 'hashed', role: 'Administrator' });
    const token = jwt.sign({ id: admin._id }, JWT_SECRET);
    const sourceTerm = await AcademicTerm.create({ name: 'Source', academicYear: '2026/2027', season: 'Winter', termStartDate: new Date(), termEndDate: new Date(Date.now() + 86400000), teachingStartDate: new Date(), teachingEndDate: new Date(Date.now() + 86400000), advisingDeadline: new Date(Date.now() + 86400000), normalStudentSwapDeadline: new Date(Date.now() + 86400000) });
    const targetTerm = await AcademicTerm.create({ name: 'Target', academicYear: '2026/2027', season: 'Spring', termStartDate: new Date(), termEndDate: new Date(Date.now() + 86400000), teachingStartDate: new Date(), teachingEndDate: new Date(Date.now() + 86400000), advisingDeadline: new Date(Date.now() + 86400000), normalStudentSwapDeadline: new Date(Date.now() + 86400000) });
    const res = await call('POST', '/term-replication/replicate', admin, {
      sourceAcademicYear: '2026/2027',
      sourceSeason: 'Winter',
      targetTermId: sourceTerm._id,
    });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /Source and target terms must be different/);
  } finally {
    await stop();
  }
});

test('term replication API - empty source term handled correctly', async () => {
  const { call, stop } = await startTestApp();
  try {
    const admin = await User.create({ fullName: 'Test Admin', email: 'admin@guc.edu.eg', password: 'hashed', role: 'Administrator' });
    const token = jwt.sign({ id: admin._id }, JWT_SECRET);
    const sourceTerm = await AcademicTerm.create({ name: 'Source', academicYear: '2026/2027', season: 'Winter', termStartDate: new Date(), termEndDate: new Date(Date.now() + 86400000), teachingStartDate: new Date(), teachingEndDate: new Date(Date.now() + 86400000), advisingDeadline: new Date(Date.now() + 86400000), normalStudentSwapDeadline: new Date(Date.now() + 86400000) });
    const targetTerm = await AcademicTerm.create({ name: 'Target', academicYear: '2026/2027', season: 'Spring', termStartDate: new Date(), termEndDate: new Date(Date.now() + 86400000), teachingStartDate: new Date(), teachingEndDate: new Date(Date.now() + 86400000), advisingDeadline: new Date(Date.now() + 86400000), normalStudentSwapDeadline: new Date(Date.now() + 86400000) });
    const res = await call('POST', '/term-replication/replicate', admin, {
      sourceAcademicYear: '2026/2027',
      sourceSeason: 'Winter',
      targetTermId: targetTerm._id,
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.copied, 0);
    assert.equal(res.body.skipped, 0);
    assert.equal(res.body.conflicted, 0);
    assert.match(res.body.message, /No course offerings found/);
  } finally {
    await stop();
  }
});

test('term replication API - successful replication copies offerings as unpublished drafts', async () => {
  const { call, stop } = await startTestApp();
  try {
    const admin = await User.create({ fullName: 'Test Admin', email: 'admin@guc.edu.eg', password: 'hashed', role: 'Administrator' });
    const token = jwt.sign({ id: admin._id }, JWT_SECRET);

    const sourceTerm = await AcademicTerm.create({ name: 'Source', academicYear: '2026/2027', season: 'Winter', termStartDate: new Date(), termEndDate: new Date(Date.now() + 86400000), teachingStartDate: new Date(), teachingEndDate: new Date(Date.now() + 86400000), advisingDeadline: new Date(Date.now() + 86400000), normalStudentSwapDeadline: new Date(Date.now() + 86400000) });
    const targetTerm = await AcademicTerm.create({ name: 'Target', academicYear: '2026/2027', season: 'Spring', termStartDate: new Date(), termEndDate: new Date(Date.now() + 86400000), teachingStartDate: new Date(), teachingEndDate: new Date(Date.now() + 86400000), advisingDeadline: new Date(Date.now() + 86400000), normalStudentSwapDeadline: new Date(Date.now() + 86400000) });

    const course = await Course.create({ code: 'CSEN 102', name: 'Intro to CS', creditHours: 6, totalHours: 4, lectureHours: 2, tutorialHours: 1, labHours: 1, courseType: 'core', major: 'Both', faculty: 'MET', recommendedSemester: 1, offeringSeason: 'Winter', prerequisites: [] });
    const instructor = await Instructor.create({ fullName: 'John Smith', name: 'John Smith', email: 'john@test.com', role: 'Instructor' });

    const offering = await CourseOffering.create({
      course: course._id,
      term: sourceTerm._id,
      academicYear: '2026/2027',
      season: 'Winter',
      assignedInstructors: [instructor._id],
      eligibleMajorGroups: [{ major: 'CS', semester: 1 }, { major: 'DMET', semester: 2 }],
      isPublished: true,
      slots: [
        { componentType: 'lecture', major: 'CS', groupNumber: '1', day: 'Monday', startTime: '09:00', endTime: '10:15', room: 'R101', maxCapacity: 30, assignedStudentCount: 5, remainingCapacity: 25, instructor: 'John Smith' },
        { componentType: 'tutorial', major: 'CS', groupNumber: '1', tutorialNumber: 'A', day: 'Monday', startTime: '10:30', endTime: '11:30', room: 'R102', maxCapacity: 15, assignedStudentCount: 0, remainingCapacity: 15, instructor: '' },
      ],
    });

    const res = await call('POST', '/term-replication/replicate', admin, {
      sourceAcademicYear: '2026/2027',
      sourceSeason: 'Winter',
      targetTermId: targetTerm._id,
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.copied, 1);
    assert.equal(res.body.skipped, 0);
    assert.equal(res.body.conflicted, 0);
    assert.equal(res.body.total, 1);

    const targetOfferings = await CourseOffering.find({ term: targetTerm._id }).populate('course').populate('assignedInstructors');
    assert.equal(targetOfferings.length, 1);
    assert.equal(targetOfferings[0].course._id.toString(), course._id.toString());
    assert.equal(targetOfferings[0].term._id.toString(), targetTerm._id.toString());
    assert.equal(targetOfferings[0].isPublished, false);
    assert.equal(targetOfferings[0].academicYear, '2026/2027');
    assert.equal(targetOfferings[0].season, 'Spring');

    assert.equal(targetOfferings[0].assignedInstructors.length, 1);
    assert.equal(targetOfferings[0].assignedInstructors[0]._id.toString(), instructor._id.toString());
    assert.equal(targetOfferings[0].eligibleMajorGroups.length, 2);
    assert.equal(targetOfferings[0].slots.length, 2);
    const lectureSlot = targetOfferings[0].slots.find(s => s.componentType === 'lecture');
    assert.equal(lectureSlot.day, 'Monday');
    assert.equal(lectureSlot.startTime, '09:00');
    assert.equal(lectureSlot.room, 'R101');
    assert.equal(lectureSlot.maxCapacity, 30);
    assert.equal(lectureSlot.remainingCapacity, 30);
    assert.equal(lectureSlot.assignedStudentCount, 0);
    assert.equal(targetOfferings[0].isPublished, false);
    assert.equal(res.body.targetTerm.name, 'Target');
  } finally {
    await stop();
  }
});

test('term replication API - duplicate offerings are skipped, not overwritten', async () => {
  const { call, stop } = await startTestApp();
  try {
    const admin = await User.create({ fullName: 'Test Admin', email: 'admin@guc.edu.eg', password: 'hashed', role: 'Administrator' });
    const token = jwt.sign({ id: admin._id }, JWT_SECRET);

    const sourceTerm = await AcademicTerm.create({ name: 'Source', academicYear: '2026/2027', season: 'Winter', termStartDate: new Date(), termEndDate: new Date(Date.now() + 86400000), teachingStartDate: new Date(), teachingEndDate: new Date(Date.now() + 86400000), advisingDeadline: new Date(Date.now() + 86400000), normalStudentSwapDeadline: new Date(Date.now() + 86400000) });
    const targetTerm = await AcademicTerm.create({ name: 'Target', academicYear: '2026/2027', season: 'Spring', termStartDate: new Date(), termEndDate: new Date(Date.now() + 86400000), teachingStartDate: new Date(), teachingEndDate: new Date(Date.now() + 86400000), advisingDeadline: new Date(Date.now() + 86400000), normalStudentSwapDeadline: new Date(Date.now() + 86400000) });

    const course = await Course.create({ code: 'CSEN 102', name: 'Intro to CS', creditHours: 6, totalHours: 4, lectureHours: 2, tutorialHours: 1, labHours: 1, courseType: 'core', major: 'Both', faculty: 'MET', recommendedSemester: 1, offeringSeason: 'Winter', prerequisites: [] });

    await CourseOffering.create({
      course: course._id,
      term: sourceTerm._id,
      academicYear: '2026/2027',
      season: 'Winter',
      slots: [],
    });
    await CourseOffering.create({
      course: course._id,
      term: targetTerm._id,
      academicYear: '2026/2027',
      season: 'Spring',
      isPublished: false,
      slots: [],
    });

    const res = await call('POST', '/term-replication/replicate', admin, {
      sourceAcademicYear: '2026/2027',
      sourceSeason: 'Winter',
      targetTermId: targetTerm._id,
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.copied, 0);
    assert.equal(res.body.skipped, 1);
    assert.equal(res.body.conflicted, 0);

    const targetOfferings = await CourseOffering.find({ term: targetTerm._id });
    assert.equal(targetOfferings.length, 1);
  } finally {
    await stop();
  }
});

test('term replication API - room conflicts are flagged', async () => {
  const { call, stop } = await startTestApp();
  try {
    const admin = await User.create({ fullName: 'Test Admin', email: 'admin@guc.edu.eg', password: 'hashed', role: 'Administrator' });
    const token = jwt.sign({ id: admin._id }, JWT_SECRET);

    const sourceTerm = await AcademicTerm.create({ name: 'Source', academicYear: '2026/2027', season: 'Winter', termStartDate: new Date(), termEndDate: new Date(Date.now() + 86400000), teachingStartDate: new Date(), teachingEndDate: new Date(Date.now() + 86400000), advisingDeadline: new Date(Date.now() + 86400000), normalStudentSwapDeadline: new Date(Date.now() + 86400000) });
    const targetTerm = await AcademicTerm.create({ name: 'Target', academicYear: '2026/2027', season: 'Spring', termStartDate: new Date(), termEndDate: new Date(Date.now() + 86400000), teachingStartDate: new Date(), teachingEndDate: new Date(Date.now() + 86400000), advisingDeadline: new Date(Date.now() + 86400000), normalStudentSwapDeadline: new Date(Date.now() + 86400000) });

    const course1 = await Course.create({ code: 'CSEN 102', name: 'Intro to CS', creditHours: 6, totalHours: 4, lectureHours: 2, tutorialHours: 1, labHours: 1, courseType: 'core', major: 'Both', faculty: 'MET', recommendedSemester: 1, offeringSeason: 'Winter', prerequisites: [] });
    const course2 = await Course.create({ code: 'CSEN 202', name: 'Data Structures', creditHours: 6, totalHours: 4, lectureHours: 2, tutorialHours: 1, labHours: 1, courseType: 'elective', major: 'CS', faculty: 'MET', recommendedSemester: 2, offeringSeason: 'Winter', prerequisites: [] });

    await CourseOffering.create({
      course: course1._id,
      term: sourceTerm._id,
      academicYear: '2026/2027',
      season: 'Winter',
      isPublished: false,
      slots: [
        { componentType: 'lecture', major: 'CS', groupNumber: '1', day: 'Monday', startTime: '09:00', endTime: '10:15', room: 'R101', maxCapacity: 30, assignedStudentCount: 0, remainingCapacity: 30, instructor: '' },
      ],
    });

    await CourseOffering.create({
      course: course2._id,
      term: sourceTerm._id,
      academicYear: '2026/2027',
      season: 'Winter',
      isPublished: false,
      slots: [
        { componentType: 'lecture', major: 'CS', groupNumber: '1', day: 'Monday', startTime: '09:00', endTime: '10:15', room: 'R101', maxCapacity: 30, assignedStudentCount: 0, remainingCapacity: 30, instructor: '' },
      ],
    });

    const res = await call('POST', '/term-replication/replicate', admin, {
      sourceAcademicYear: '2026/2027',
      sourceSeason: 'Winter',
      targetTermId: targetTerm._id,
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.copied, 1);
    assert.equal(res.body.conflicted, 1);

    const conflicted = res.body.results.find(r => r.status === 'conflicted');
    assert.ok(conflicted, 'Should have a conflicted result');
    assert.match(conflicted.reason, /room/i);
  } finally {
    await stop();
  }
});

test('term replication API - instructor conflicts are flagged', async () => {
  const { call, stop } = await startTestApp();
  try {
    const admin = await User.create({ fullName: 'Test Admin', email: 'admin@guc.edu.eg', password: 'hashed', role: 'Administrator' });
    const token = jwt.sign({ id: admin._id }, JWT_SECRET);

    const sourceTerm = await AcademicTerm.create({ name: 'Source', academicYear: '2026/2027', season: 'Winter', termStartDate: new Date(), termEndDate: new Date(Date.now() + 86400000), teachingStartDate: new Date(), teachingEndDate: new Date(Date.now() + 86400000), advisingDeadline: new Date(Date.now() + 86400000), normalStudentSwapDeadline: new Date(Date.now() + 86400000) });
    const targetTerm = await AcademicTerm.create({ name: 'Target', academicYear: '2026/2027', season: 'Spring', termStartDate: new Date(), termEndDate: new Date(Date.now() + 86400000), teachingStartDate: new Date(), teachingEndDate: new Date(Date.now() + 86400000), advisingDeadline: new Date(Date.now() + 86400000), normalStudentSwapDeadline: new Date(Date.now() + 86400000) });

    const course1 = await Course.create({ code: 'CSEN 102', name: 'Intro to CS', creditHours: 6, totalHours: 4, lectureHours: 2, tutorialHours: 1, labHours: 1, courseType: 'core', major: 'Both', faculty: 'MET', recommendedSemester: 1, offeringSeason: 'Winter', prerequisites: [] });
    const course2 = await Course.create({ code: 'CSEN 202', name: 'Data Structures', creditHours: 6, totalHours: 4, lectureHours: 2, tutorialHours: 1, labHours: 1, courseType: 'elective', major: 'CS', faculty: 'MET', recommendedSemester: 2, offeringSeason: 'Winter', prerequisites: [] });

    const instructor1 = await Instructor.create({ fullName: 'John Smith', name: 'John Smith', email: 'john@test.com', role: 'Instructor' });
    const instructor2 = await Instructor.create({ fullName: 'Jane Doe', name: 'Jane Doe', email: 'jane@test.com', role: 'Instructor' });

    await CourseOffering.create({
      course: course1._id,
      term: sourceTerm._id,
      academicYear: '2026/2027',
      season: 'Winter',
      isPublished: false,
      assignedInstructors: [instructor1._id],
      slots: [
        { componentType: 'lecture', major: 'CS', groupNumber: '1', day: 'Monday', startTime: '09:00', endTime: '10:15', room: 'R101', maxCapacity: 30, assignedStudentCount: 0, remainingCapacity: 30, instructor: 'John Smith' },
      ],
    });

    await CourseOffering.create({
      course: course2._id,
      term: sourceTerm._id,
      academicYear: '2026/2027',
      season: 'Winter',
      isPublished: false,
      assignedInstructors: [instructor2._id],
      slots: [
        { componentType: 'lecture', major: 'CS', groupNumber: '1', day: 'Monday', startTime: '09:00', endTime: '10:15', room: 'R102', maxCapacity: 30, assignedStudentCount: 0, remainingCapacity: 30, instructor: 'John Smith' },
      ],
    });

    const res = await call('POST', '/term-replication/replicate', admin, {
      sourceAcademicYear: '2026/2027',
      sourceSeason: 'Winter',
      targetTermId: targetTerm._id,
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.copied, 1);
    assert.equal(res.body.conflicted, 1);

    const conflicted = res.body.results.find(r => r.status === 'conflicted');
    assert.ok(conflicted, 'Should have a conflicted result');
    assert.match(conflicted.reason, /instructor/i);
  } finally {
    await stop();
  }
});

test('term replication API - target conflicts require an overlapping time and match the actual room', async () => {
  const { call, stop } = await startTestApp();
  try {
    const admin = await User.create({
      fullName: 'Test Admin',
      email: 'admin@guc.edu.eg',
      password: 'hashed',
      role: 'Administrator',
    });
    const sourceTerm = await AcademicTerm.create({
      name: 'Conflict Source',
      academicYear: '2026/2027',
      season: 'Winter',
      termStartDate: new Date(),
      termEndDate: new Date(Date.now() + 86400000),
      teachingStartDate: new Date(),
      teachingEndDate: new Date(Date.now() + 86400000),
      advisingDeadline: new Date(Date.now() + 86400000),
      normalStudentSwapDeadline: new Date(Date.now() + 86400000),
    });
    const targetTerm = await AcademicTerm.create({
      name: 'Conflict Target',
      academicYear: '2026/2027',
      season: 'Spring',
      termStartDate: new Date(),
      termEndDate: new Date(Date.now() + 86400000),
      teachingStartDate: new Date(),
      teachingEndDate: new Date(Date.now() + 86400000),
      advisingDeadline: new Date(Date.now() + 86400000),
      normalStudentSwapDeadline: new Date(Date.now() + 86400000),
    });
    const courses = await Course.create([
      { code: 'CSEN 311', name: 'Target Room Course', creditHours: 6, totalHours: 4, lectureHours: 2, tutorialHours: 1, labHours: 1, courseType: 'core', major: 'CS', faculty: 'MET', recommendedSemester: 3, offeringSeason: 'Spring', prerequisites: [] },
      { code: 'CSEN 312', name: 'Overlapping Room Course', creditHours: 6, totalHours: 4, lectureHours: 2, tutorialHours: 1, labHours: 1, courseType: 'core', major: 'CS', faculty: 'MET', recommendedSemester: 3, offeringSeason: 'Winter', prerequisites: [] },
      { code: 'CSEN 313', name: 'Non-overlapping Room Course', creditHours: 6, totalHours: 4, lectureHours: 2, tutorialHours: 1, labHours: 1, courseType: 'core', major: 'CS', faculty: 'MET', recommendedSemester: 3, offeringSeason: 'Winter', prerequisites: [] },
    ]);
    const slot = (day, startTime, endTime, instructor) => ({
      componentType: 'lecture',
      major: 'CS',
      groupNumber: '1',
      day,
      startTime,
      endTime,
      room: 'R311',
      maxCapacity: 30,
      assignedStudentCount: 0,
      remainingCapacity: 30,
      instructor,
    });
    await CourseOffering.create({
      course: courses[0]._id,
      term: targetTerm._id,
      academicYear: targetTerm.academicYear,
      season: targetTerm.season,
      slots: [slot('Monday', '09:00', '10:00', 'Existing Instructor')],
    });
    await CourseOffering.create([
      {
        course: courses[1]._id,
        term: sourceTerm._id,
        academicYear: sourceTerm.academicYear,
        season: sourceTerm.season,
        slots: [slot('Monday', '09:30', '10:30', 'Different Instructor')],
      },
      {
        course: courses[2]._id,
        term: sourceTerm._id,
        academicYear: sourceTerm.academicYear,
        season: sourceTerm.season,
        slots: [slot('Tuesday', '09:00', '10:00', 'Different Instructor')],
      },
    ]);

    const response = await call('POST', '/term-replication/replicate', admin, {
      sourceAcademicYear: sourceTerm.academicYear,
      sourceSeason: sourceTerm.season,
      targetTermId: String(targetTerm._id),
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.copied, 1);
    assert.equal(response.body.conflicted, 1);
    assert.equal(
      response.body.results.find(item => item.courseCode === 'CSEN 312').action,
      'conflicted',
    );
    assert.equal(
      response.body.results.find(item => item.courseCode === 'CSEN 313').action,
      'copied',
    );
  } finally {
    await stop();
  }
});

test('term replication API - enrolled students and remaining capacity are NOT copied', async () => {
  const { call, stop } = await startTestApp();
  try {
    const admin = await User.create({ fullName: 'Test Admin', email: 'admin@guc.edu.eg', password: 'hashed', role: 'Administrator' });
    const token = jwt.sign({ id: admin._id }, JWT_SECRET);

    const sourceTerm = await AcademicTerm.create({ name: 'Source', academicYear: '2026/2027', season: 'Winter', termStartDate: new Date(), termEndDate: new Date(Date.now() + 86400000), teachingStartDate: new Date(), teachingEndDate: new Date(Date.now() + 86400000), advisingDeadline: new Date(Date.now() + 86400000), normalStudentSwapDeadline: new Date(Date.now() + 86400000) });
    const targetTerm = await AcademicTerm.create({ name: 'Target', academicYear: '2026/2027', season: 'Spring', termStartDate: new Date(), termEndDate: new Date(Date.now() + 86400000), teachingStartDate: new Date(), teachingEndDate: new Date(Date.now() + 86400000), advisingDeadline: new Date(Date.now() + 86400000), normalStudentSwapDeadline: new Date(Date.now() + 86400000) });

    const course = await Course.create({ code: 'CSEN 102', name: 'Intro to CS', creditHours: 6, totalHours: 4, lectureHours: 2, tutorialHours: 1, labHours: 1, courseType: 'core', major: 'Both', faculty: 'MET', recommendedSemester: 1, offeringSeason: 'Winter', prerequisites: [] });
    const instructor = await Instructor.create({ fullName: 'John Smith', name: 'John Smith', email: 'john@test.com', role: 'Instructor' });

    const offering = await CourseOffering.create({
      course: course._id,
      term: sourceTerm._id,
      academicYear: '2026/2027',
      season: 'Winter',
      assignedInstructors: [instructor._id],
      eligibleMajorGroups: [{ major: 'CS', semester: 1 }],
      isPublished: true,
      slots: [
        { componentType: 'lecture', major: 'CS', groupNumber: '1', day: 'Monday', startTime: '09:00', endTime: '10:15', room: 'R101', maxCapacity: 30, assignedStudentCount: 15, remainingCapacity: 15, instructor: 'John Smith' },
      ],
    });

    const res = await call('POST', '/term-replication/replicate', admin, {
      sourceAcademicYear: '2026/2027',
      sourceSeason: 'Winter',
      targetTermId: targetTerm._id,
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.copied, 1);

    const targetOfferings = await CourseOffering.find({ term: targetTerm._id }).populate('course').populate('assignedInstructors');
    const targetOffering = targetOfferings[0];
    assert.equal(targetOffering.slots[0].assignedStudentCount, 0, 'Assigned student count should be 0');
    assert.equal(targetOffering.slots[0].remainingCapacity, 30, 'Remaining capacity should be recalculated from max capacity');
    assert.equal(targetOffering.slots[0].maxCapacity, 30, 'Max capacity should be preserved');
    assert.equal(targetOffering.isPublished, false, 'Should start as unpublished draft');
    assert.equal(targetOffering.eligibleMajorGroups.length, 1);
    assert.equal(targetOffering.assignedInstructors.length, 1);
  } finally {
    await stop();
  }
});

test('term replication API - target-existing offerings are not overwritten', async () => {
  const { call, stop } = await startTestApp();
  try {
    const admin = await User.create({ fullName: 'Test Admin', email: 'admin@guc.edu.eg', password: 'hashed', role: 'Administrator' });
    const token = jwt.sign({ id: admin._id }, JWT_SECRET);

    const sourceTerm = await AcademicTerm.create({ name: 'Source', academicYear: '2026/2027', season: 'Winter', termStartDate: new Date(), termEndDate: new Date(Date.now() + 86400000), teachingStartDate: new Date(), teachingEndDate: new Date(Date.now() + 86400000), advisingDeadline: new Date(Date.now() + 86400000), normalStudentSwapDeadline: new Date(Date.now() + 86400000) });
    const targetTerm = await AcademicTerm.create({ name: 'Target', academicYear: '2026/2027', season: 'Spring', termStartDate: new Date(), termEndDate: new Date(Date.now() + 86400000), teachingStartDate: new Date(), teachingEndDate: new Date(Date.now() + 86400000), advisingDeadline: new Date(Date.now() + 86400000), normalStudentSwapDeadline: new Date(Date.now() + 86400000) });

    const course = await Course.create({ code: 'CSEN 102', name: 'Intro to CS', creditHours: 6, totalHours: 4, lectureHours: 2, tutorialHours: 1, labHours: 1, courseType: 'core', major: 'Both', faculty: 'MET', recommendedSemester: 1, offeringSeason: 'Winter', prerequisites: [] });

    const originalTarget = await CourseOffering.create({
      course: course._id,
      term: targetTerm._id,
      academicYear: '2026/2027',
      season: 'Spring',
      isPublished: true,
      slots: [
        { componentType: 'lecture', major: 'CS', groupNumber: '1', day: 'Monday', startTime: '09:00', endTime: '10:15', room: 'R101', maxCapacity: 30, assignedStudentCount: 0, remainingCapacity: 30, instructor: '' },
      ],
    });
    await CourseOffering.create({
      course: course._id,
      term: sourceTerm._id,
      academicYear: '2026/2027',
      season: 'Winter',
      slots: [],
    });

    const res = await call('POST', '/term-replication/replicate', admin, {
      sourceAcademicYear: '2026/2027',
      sourceSeason: 'Winter',
      targetTermId: targetTerm._id,
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.skipped, 1);

    const updatedTarget = await CourseOffering.findById(originalTarget._id);
    assert.equal(updatedTarget.slots.length, 1, 'Original offering should still have 1 slot');
    assert.equal(updatedTarget.isPublished, true, 'Original offering should remain published');
    assert.equal(updatedTarget.slots[0].room, 'R101', 'Original offering room should be unchanged');
  } finally {
    await stop();
  }
});

test('term replication compensates partial writes when MongoDB transactions are unavailable', async () => {
  const { stop } = await startTestApp();
  try {
    const now = Date.now();
    const dates = {
      termStartDate: new Date(now),
      termEndDate: new Date(now + 86400000),
      teachingStartDate: new Date(now),
      teachingEndDate: new Date(now + 86400000),
      advisingDeadline: new Date(now + 86400000),
      normalStudentSwapDeadline: new Date(now + 86400000),
    };
    const [sourceTerm, targetTerm] = await AcademicTerm.create([
      { name: 'Partial Failure Source', academicYear: '2026/2027', season: 'Winter', ...dates },
      { name: 'Partial Failure Target', academicYear: '2026/2027', season: 'Spring', ...dates },
    ]);
    const courses = await Course.create([
      { code: 'CSEN 921', name: 'Valid Offering', creditHours: 6, totalHours: 4, lectureHours: 2, tutorialHours: 1, labHours: 1, courseType: 'core', major: 'CS', faculty: 'MET', recommendedSemester: 3, offeringSeason: 'Winter', prerequisites: [] },
      { code: 'CSEN 922', name: 'Invalid Offering', creditHours: 6, totalHours: 4, lectureHours: 2, tutorialHours: 1, labHours: 1, courseType: 'core', major: 'CS', faculty: 'MET', recommendedSemester: 3, offeringSeason: 'Winter', prerequisites: [] },
    ]);
    await CourseOffering.create({
      course: courses[0]._id,
      term: sourceTerm._id,
      academicYear: sourceTerm.academicYear,
      season: sourceTerm.season,
      slots: [],
    });
    await CourseOffering.collection.insertOne({
      course: courses[1]._id,
      term: sourceTerm._id,
      academicYear: sourceTerm.academicYear,
      season: sourceTerm.season,
      assignedInstructors: [],
      eligibleMajorGroups: [],
      isPublished: false,
      slots: [{
        componentType: 'invalid-component',
        groupNumber: '1',
        day: 'Monday',
        startTime: '09:00',
        endTime: '10:00',
        room: 'R922',
        maxCapacity: 30,
        assignedStudentCount: 0,
        remainingCapacity: 30,
        instructor: '',
      }],
    });

    await assert.rejects(replicateTerm({
      sourceAcademicYear: sourceTerm.academicYear,
      sourceSeason: sourceTerm.season,
      targetTermId: String(targetTerm._id),
    }));
    assert.equal(
      await CourseOffering.countDocuments({ term: targetTerm._id }),
      0,
      'A failed replication must remove any earlier offering created during that request',
    );
  } finally {
    await stop();
  }
});

test('term replication preview confirms copies before writing and uses MongoDB transactions when supported', async () => {
  const { call, stop } = await startTestApp({ replicaSet: true });
  try {
    const admin = await User.create({
      fullName: 'Replication Admin',
      email: 'replication-admin@guc.edu.eg',
      password: 'hashed',
      role: 'Administrator',
    });
    const now = Date.now();
    const termDates = {
      termStartDate: new Date(now),
      termEndDate: new Date(now + 86400000),
      teachingStartDate: new Date(now),
      teachingEndDate: new Date(now + 86400000),
      advisingDeadline: new Date(now + 86400000),
      normalStudentSwapDeadline: new Date(now + 86400000),
    };
    const [sourceTerm, targetTerm] = await AcademicTerm.create([
      { name: 'Preview Source', academicYear: '2026/2027', season: 'Winter', ...termDates },
      { name: 'Preview Target', academicYear: '2026/2027', season: 'Spring', ...termDates },
    ]);
    const course = await Course.create({
      code: 'CSEN 901',
      name: 'Replication Test Course',
      creditHours: 6,
      totalHours: 4,
      lectureHours: 2,
      tutorialHours: 1,
      labHours: 1,
      courseType: 'core',
      major: 'Both',
      faculty: 'MET',
      recommendedSemester: 1,
      offeringSeason: 'Winter',
      prerequisites: [],
    });
    const sourceOffering = await CourseOffering.create({
      course: course._id,
      term: sourceTerm._id,
      academicYear: sourceTerm.academicYear,
      season: sourceTerm.season,
      isPublished: true,
      eligibleMajorGroups: [{ major: 'CS', semester: 1 }],
      slots: [{
        componentType: 'lecture',
        major: 'CS',
        groupNumber: '1',
        day: 'Monday',
        startTime: '09:00',
        endTime: '10:15',
        room: 'PREVIEW-101',
        maxCapacity: 30,
        assignedStudentCount: 7,
        remainingCapacity: 23,
        instructor: 'Test Instructor',
      }],
    });
    const sourceSchedule = await Schedule.create({
      student: admin._id,
      term: sourceTerm._id,
      scheduleType: 'Advising',
      allowedCreditHours: 34,
      assignedSlots: [{
        course: course._id,
        courseOffering: sourceOffering._id,
        slotId: sourceOffering.slots[0]._id,
        componentType: 'lecture',
        major: 'CS',
        groupNumber: '1',
        day: 'Monday',
        startTime: '09:00',
        endTime: '10:15',
        room: 'PREVIEW-101',
      }],
    });
    const request = {
      sourceAcademicYear: sourceTerm.academicYear,
      sourceSeason: sourceTerm.season,
      targetTermId: String(targetTerm._id),
    };

    const options = await call('GET', '/term-replication/options', admin);
    assert.equal(options.status, 200);
    assert.equal(options.body.terms.length, 2);

    const preview = await call('POST', '/term-replication/preview', admin, request);
    assert.equal(preview.status, 200);
    assert.equal(preview.body.copied, 1);
    assert.equal(await CourseOffering.countDocuments({ term: targetTerm._id }), 0, 'Preview must not write records');

    const replicated = await call('POST', '/term-replication/replicate', admin, request);
    assert.equal(replicated.status, 200);
    assert.equal(replicated.body.copied, 1);
    const copied = await CourseOffering.findOne({ term: targetTerm._id, course: course._id });
    assert.ok(copied);
    assert.equal(copied.isPublished, false);
    assert.equal(copied.slots[0].assignedStudentCount, 0);
    assert.equal(copied.slots[0].remainingCapacity, copied.slots[0].maxCapacity);
    assert.notEqual(String(copied.slots[0]._id), String(sourceOffering.slots[0]._id));
    assert.equal(await Schedule.countDocuments({ term: targetTerm._id }), 0, 'Schedule assignments must not be copied');
    const unchangedSourceSchedule = await Schedule.findById(sourceSchedule._id);
    assert.equal(unchangedSourceSchedule.assignedSlots.length, 1, 'The source schedule must remain unchanged');
    assert.notEqual(
      String(copied.eligibleMajorGroups[0]._id),
      String(sourceOffering.eligibleMajorGroups[0]._id),
    );

    const repeated = await call('POST', '/term-replication/replicate', admin, request);
    assert.equal(repeated.status, 200);
    assert.equal(repeated.body.skipped, 1);
    assert.equal(await CourseOffering.countDocuments({ term: targetTerm._id }), 1);
  } finally {
    await stop();
  }
});
