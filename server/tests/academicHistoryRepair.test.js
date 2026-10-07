import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import User from '../models/User.js';
import Course from '../models/Course.js';
import { planAcademicRepair, repairAcademicHistory } from '../scripts/repairAcademicHistory.js';

test('database repair previews, backs up, applies only academic fields, is idempotent and rejects concurrent edits', async t => {
  const mongo = await MongoMemoryServer.create();
  const temp = await mkdtemp(join(tmpdir(), 'academic-repair-'));
  try {
    await mongoose.connect(mongo.getUri());
    const courses = await Course.create(Array.from({ length: 4 }, (_, i) => ({ code: `CSEN ${100 + i}`, name: `Fixture ${i}`,
      creditHours: 6, totalHours: 6, courseType: 'core', offeringSeason: 'Winter', major: 'Both', recommendedSemester: 1 })));
    const demo = await User.create({ fullName: 'Fictional', email: 'dev.fixture@student.guc.edu.eg', studentId: '99-90013',
      role: 'Advising Student', major: 'CS', currentSemester: 5, password: 'unchanged', walletBalance: 1234, gpa: 2 });
    const real = await User.create({ fullName: 'Other', email: 'other@student.guc.edu.eg', studentId: '64-12345',
      role: 'Advising Student', password: 'unchanged' });
    const demoBefore = await User.findById(demo._id).lean();
    const realBefore = await User.findById(real._id).lean();
    const preview = await repairAcademicHistory({ demo: true, academicYear: '2025/2026' });
    assert.equal(preview.changes, 1); assert.equal(preview.demoStudents, 1);
    assert.deepEqual(await User.findById(demo._id).lean(), demoBefore, 'preview never writes');
    await assert.rejects(repairAcademicHistory({ apply: true, demo: true }), /backup/);
    const backupPath = join(temp, 'backup.json');
    await repairAcademicHistory({ apply: true, demo: true, backupPath, academicYear: '2025/2026' });
    const after = await User.findById(demo._id).lean();
    assert.equal(after.academicResults.length, 6);
    assert.equal(new Set(after.academicResults.map(row => row.season)).size, 5);
    assert.equal(after.completedCourses.length, 2); assert.equal(after.failedCourses.length, 1); assert.equal(after.unattendedCourses.length, 1);
    for (const field of ['password', 'walletBalance', 'gpa', 'major', 'currentSemester', 'email', 'assignedAdvisor']) assert.deepEqual(after[field], demoBefore[field]);
    assert.deepEqual(await User.findById(real._id).lean(), realBefore, 'real empty student is never populated');
    const backup = mongoose.mongo.BSON.EJSON.parse(await readFile(backupPath, 'utf8'));
    assert.equal(backup.records.length, 1); assert.equal(String(backup.records[0].id), String(demo._id));
    assert.deepEqual(backup.records[0].before.academicResults, []);
    const again = await repairAcademicHistory({ demo: true, academicYear: '2025/2026' });
    assert.equal(again.changes, 0, 'rerunning cannot duplicate attempts or regenerate fixtures');
    await assert.rejects(repairAcademicHistory({ apply: true, backupPath }), { code: 'EEXIST' });
    assert.equal(planAcademicRepair(after, courses.map(course => course.toObject()), { demo: true }).demoAdded, false);
    await User.updateOne({ _id: demo._id }, { $set: { failedCourses: [courses[0]._id] } });
    const originalUpdate = User.updateOne.bind(User);
    t.mock.method(User, 'updateOne', async (...args) => {
      await User.collection.updateOne({ _id: demo._id }, { $set: { failedCourses: [courses[1]._id] } });
      return originalUpdate(...args);
    });
    await assert.rejects(repairAcademicHistory({ apply: true, backupPath: join(temp, 'concurrent.json') }), /changed during repair/);
    assert.deepEqual((await User.findById(demo._id).lean()).failedCourses.map(String), [String(courses[1]._id)]);
    t.mock.restoreAll();
  } finally { await mongoose.disconnect(); await mongo.stop(); await rm(temp, { recursive: true, force: true }); }
});

test('repair copies valid legacy attempts, clears passed failures and retains undated or unresolved data', () => {
  const course = { _id: new mongoose.Types.ObjectId(), code: 'CSEN 101', name: 'Fixture', creditHours: 6 };
  const row = { course: course._id, courseCode: course.code, grade: 'B', academicYear: '2025/2026', season: '1st makeup', creditHours: 6 };
  const original = { _id: new mongoose.Types.ObjectId(), academicResults: [], completedCourses: [row, { courseCode: 'UNDATED', grade: 'B' }],
    failedCourses: [course._id, course._id], unattendedCourses: [course._id] };
  const plan = planAcademicRepair(original, [course]);
  assert.equal(plan.blocked, false); assert.equal(plan.changes.academicResults.length, 1);
  assert.equal(plan.changes.academicResults[0].season, 'First Makeup');
  assert.deepEqual(plan.changes.failedCourses, []); assert.deepEqual(plan.changes.unattendedCourses, []);
  assert.ok(plan.issues.some(issue => issue.courseCode === 'UNDATED'));
  assert.equal(plan.changes.completedCourses, undefined, 'incomplete legacy rows remain untouched');
  const missing = planAcademicRepair({ ...original, failedCourses: [new mongoose.Types.ObjectId()] }, [course]);
  assert.equal(missing.blocked, true); assert.ok(missing.issues.length);
  const noGrade = planAcademicRepair({ ...original, completedCourses: [{ ...row, grade: null }] }, [course]);
  assert.equal(noGrade.changes.failedCourses?.length, 1, 'unknown grade cannot clear an unresolved failure');
});
