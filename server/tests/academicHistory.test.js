import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, seed } from './helpers/testApp.js';
import User from '../models/User.js';
import Course from '../models/Course.js';
import Schedule from '../models/Schedule.js';
import AcademicTerm from '../models/AcademicTerm.js';

test('Req 54 partitions academic history, computes hours, and enforces ownership', async () => {
  const app = await startTestApp();
  try {
    const f = await seed();
    await User.updateOne({ _id: f.alice._id }, { $set: { isAdvisingActive: true } });
    const create = (code, extra = {}) => Course.create({ code, name: code + ' name', creditHours: 3, totalHours: 3, lectureHours: 3, courseType: 'core', major: 'CS', offeringSeason: 'Winter', ...extra });
    const completed = await create('CSEN 101');
    const current = await create('CSEN 201');
    const remaining = await create('CSEN 301', { prerequisites: [completed._id], prerequisiteCodes: ['CSEN 101'], offeringSeason: 'Spring' });
    await create('DMET 101', { major: 'DMET' });
    await User.updateOne({ _id: f.sara._id }, { $set: { assignedAdvisor: f.alice._id, gpa: 1.5, completedCourses: [{ course: completed._id, courseCode: completed.code, creditHours: 3, grade: 'A', academicYear: '2025/2026', season: 'Winter' }] } });
    await AcademicTerm.updateOne({ _id: f.schedule.term }, { $set: { isCurrent: true } });
    await Schedule.updateOne({ _id: f.schedule._id }, { $set: { selectedCourses: [{ course: current._id, courseCode: current.code, creditHours: 3 }] } });
    for (const viewer of [f.sara, f.alice, f.coord]) {
      const result = await app.call('GET', `/academic-history/${f.sara._id}`, viewer);
      assert.equal(result.status, 200);
      assert.equal(result.body.student.advisor.fullName, f.alice.fullName);
      assert.equal(result.body.student.completedHours, 3);
      assert.equal(result.body.student.major, 'CS');
      assert.equal(result.body.student.gpa, 1.5);
      assert.equal(result.body.completed[0].grade, 'A');
      assert.deepEqual(result.body.current.map(c => c.courseCode), [current.code]);
      assert.deepEqual(result.body.remaining.map(c => c.courseCode), [remaining.code]);
      assert.deepEqual(result.body.remaining[0].prerequisites, [completed.code]);
      assert.equal(result.body.remaining[0].offeringSeason, 'Spring');
    }
    assert.equal((await app.call('GET', '/academic-history/me', f.sara)).status, 200);
    const other = await f.makeUser({ fullName: 'Other', email: 'other@student.guc.edu.eg', role: 'Advising Student' });
    assert.equal((await app.call('GET', `/academic-history/${f.sara._id}`, other)).status, 403);
    assert.equal((await app.call('GET', `/academic-history/${f.sara._id}/transcript?year=2025/2026`, other)).status, 403);
    assert.equal((await app.call('GET', `/academic-history/${f.sara._id}`, f.nour)).status, 403);
    assert.equal((await app.call('GET', `/academic-history/${f.sara._id}`, f.admin)).status, 403);
    assert.equal((await app.call('GET', `/academic-history/${f.nour._id}`, f.alice)).status, 404);
    await User.updateOne({ _id: f.sara._id }, { $set: { academicResults: [
      { courseCode: 'CSEN 301', grade: 'F', academicYear: '2025/2026', season: 'Spring', creditHours: 3, outcome: 'Failed' },
      { courseCode: 'CSEN 301', grade: 'F', academicYear: '2025/2026', season: 'First Makeup', creditHours: 3, outcome: 'Failed' },
      { courseCode: 'CSEN 301', grade: 'I', academicYear: '2025/2026', season: 'Second Makeup', creditHours: 3, outcome: 'Incomplete' },
      { courseCode: 'CSEN 201', grade: 'W', academicYear: '2025/2026', season: 'Summer', creditHours: 3, outcome: 'Withdrawn' },
      { courseCode: 'CSEN 401', grade: 'F', academicYear: '2026/2027', season: 'Winter', creditHours: 3, outcome: 'Failed' },
    ], failedCourses: [remaining._id], unattendedCourses: [current._id] } });
    const yearly = await app.call('GET', `/academic-history/${f.sara._id}/transcript?year=2025/2026`, f.sara);
    assert.equal(yearly.status, 200);
    assert.equal(yearly.body.length, 5);
    assert.deepEqual(new Set(yearly.body.map(record => record.season)), new Set(['Winter', 'Spring', 'First Makeup', 'Second Makeup', 'Summer']));
    assert.equal(yearly.body.filter(record => record.outcome === 'Failed').length, 2);
    const full = await app.call('GET', '/academic-history/me', f.sara);
    assert.equal(full.body.student.completedHours, 3, 'failed and other non-passing attempts do not add completed credits');
    assert.equal(full.body.undatedResults.length, 1, 'legacy unattended IDs remain visible without invented dates');
    assert.equal((await app.call('GET', `/academic-history/${f.sara._id}/transcript?year=2026/2027`, f.coord)).body.length, 1);
  } finally { await app.stop(); }
});
