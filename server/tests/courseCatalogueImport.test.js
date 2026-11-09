import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import Course from '../models/Course.js';
import User from '../models/User.js';
import app from '../server.js';
import { importCourses } from '../services/courseCatalogueService.js';

let database;
const previousSecret = process.env.JWT_SECRET;
const input = (code, extra = {}) => ({ code, name: code, creditHours: 6, lectureHours: 2,
  tutorialHours: 2, labHours: 2, totalHours: 6, courseType: 'core', faculty: 'MET',
  facultyMajor: 'CS', major: 'CS', recommendedSemester: 1, offeringSeason: 'Winter',
  prerequisites: [], prerequisiteCodes: [], ...extra });
const row = (code, name = code, prerequisites = '', extra = {}) => ({ code, name,
  creditHours: 6, courseType: 'core', faculty: 'MET', facultyMajor: 'CS',
  recommendedSemester: 1, offeringSeason: 'Winter', prerequisites, ...extra });
const file = rows => {
  const headers = ['code', 'name', 'creditHours', 'courseType', 'faculty', 'facultyMajor',
    'recommendedSemester', 'offeringSeason', 'prerequisites'];
  const quote = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
  return Buffer.from([headers.join(','), ...rows.map(r => headers.map(key => quote(r[key])).join(','))].join('\n'));
};
const snapshot = () => Course.find().sort({ code: 1 }).lean();
const rejected = async (rows, expected) => {
  const before = await snapshot();
  await assert.rejects(importCourses(file(rows)), error => {
    assert.equal(error.status, 400);
    assert.ok(error.details.some(detail => expected.test(detail)), JSON.stringify(error.details));
    return true;
  });
  assert.deepEqual(await snapshot(), before, 'invalid files change no catalogue records');
};

before(async () => {
  database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(database.getUri());
  await Promise.all([Course.init(), User.init()]);
  process.env.JWT_SECRET = 'isolated-csv-import-test-secret';
});
beforeEach(async () => { await Promise.all([Course.deleteMany({}), User.deleteMany({})]); });
after(async () => {
  await mongoose.disconnect();
  if (database) await database.stop();
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
});

test('mixed CSV preview and import update in place and preserve unrelated records', async () => {
  const base = await Course.create(input('BASE'));
  const existing = await Course.create(input('EXISTING', { prerequisites: [base._id], prerequisiteCodes: [base.code] }));
  const dependent = await Course.create(input('DEPENDENT', { prerequisites: [existing._id], prerequisiteCodes: [existing.code] }));
  const related = ['schedules', 'courseofferings', 'users'];
  const relatedIds = [];
  for (const collection of related) {
    const result = await mongoose.connection.db.collection(collection).insertOne({ course: existing._id,
      academicResults: [{ course: existing._id, courseCode: existing.code, grade: 'A' }], marker: 'keep this record' });
    relatedIds.push(result.insertedId);
  }
  const relatedBefore = await Promise.all(related.map((collection, i) => mongoose.connection.db.collection(collection).findOne({ _id: relatedIds[i] })));
  const before = await snapshot();
  const csv = file([row(' existing ', 'Updated Course', 'BASE'), row('NEW', 'New Course', 'EXISTING')]);
  const preview = await importCourses(csv, { preview: true });
  assert.equal(preview.count, 2); assert.equal(preview.created, 1); assert.equal(preview.updated, 1);
  assert.deepEqual(preview.items.map(c => c.action), ['update', 'create']);
  assert.deepEqual(await snapshot(), before, 'preview writes nothing, including version counters');
  assert.deepEqual(await importCourses(csv), { success: true, count: 2, created: 1, updated: 1 });
  const updated = await Course.findOne({ code: 'EXISTING' });
  assert.equal(updated.id, existing.id);
  assert.equal(updated.createdAt.toISOString(), existing.createdAt.toISOString());
  assert.equal(updated.name, 'Updated Course');
  assert.deepEqual([updated.lectureHours, updated.tutorialHours, updated.labHours], [2, 2, 2]);
  assert.deepEqual(updated.prerequisiteCodes, ['BASE']);
  const inserted = await Course.findOne({ code: 'NEW' });
  assert.equal(String(inserted.prerequisites[0]), existing.id);
  assert.deepEqual(inserted.prerequisiteCodes, ['EXISTING']);
  assert.deepEqual(await Course.findById(dependent._id).lean(), before.find(c => c.code === 'DEPENDENT'));
  assert.deepEqual(await Promise.all(related.map((collection, i) => mongoose.connection.db.collection(collection).findOne({ _id: relatedIds[i] }))), relatedBefore);
  assert.deepEqual(await importCourses(csv), { success: true, count: 2, created: 0, updated: 2 });
  assert.equal(await Course.countDocuments({ code: 'EXISTING' }), 1);
  assert.equal((await Course.findOne({ code: 'NEW' })).id, inserted.id);
});

test('a CSV update can change credits, classification and prerequisites to a course in the same file', async () => {
  const existing = await Course.create(input('EXISTING'));
  await importCourses(file([
    row('EXISTING', 'Changed', 'NEW', { creditHours: 4, facultyMajor: 'DMET', courseType: 'elective', recommendedSemester: 5, offeringSeason: 'Summer' }),
    row('NEW'),
  ]));
  const updated = await Course.findById(existing._id);
  assert.equal(updated.creditHours, 4); assert.equal(updated.totalHours, 4);
  assert.deepEqual([updated.lectureHours, updated.tutorialHours, updated.labHours], [4, 0, 0]);
  assert.equal(updated.major, 'DMET'); assert.equal(updated.facultyMajor, 'DMET');
  assert.equal(updated.courseType, 'elective'); assert.equal(updated.recommendedSemester, 5);
  assert.equal(updated.offeringSeason, 'Summer');
  assert.deepEqual(updated.prerequisiteCodes, ['NEW']);
  assert.equal(String(updated.prerequisites[0]), (await Course.findOne({ code: 'NEW' })).id);
});

test('row errors reject a mixed create/update file atomically', async () => {
  await Course.create(input('EXISTING'));
  await rejected([row('EXISTING', 'Do not save'), row('NEW', 'Invalid', 'MISSING')], /Row 3: Prerequisite MISSING not found/);
  await rejected([row('EXISTING', 'Do not save'), row('NEW', 'Invalid', '', { creditHours: 'not a number' })], /Row 3: Credit hours/);
  await rejected([row('EXISTING', 'Do not save'), row(' existing ')], /Row 3: Duplicate course code/);
  await rejected([row('EXISTING', 'Do not save'), row('NEW', 'Invalid', 'NEW')], /Row 3: Course cannot be a prerequisite of itself/);
});

test('cycle detection checks the final graph, including existing courses outside the CSV', async () => {
  const a = await Course.create(input('A'));
  const b = await Course.create(input('B', { prerequisites: [a._id], prerequisiteCodes: ['A'] }));
  await rejected([row('A', 'Cycle', 'B'), row('NEW')], /Row 2: Circular dependency/);
  await importCourses(file([row('A', 'A', 'B'), row('B', 'B', '')]));
  assert.deepEqual((await Course.findById(a._id)).prerequisiteCodes, ['B']);
  assert.deepEqual((await Course.findById(b._id)).prerequisites, []);
});

test('CSV keeps catalogue deletion rules and permits only previously retained deleted prerequisites', async () => {
  const deleted = await Course.create(input('DELETED', { isDeleted: true, deletedAt: new Date() }));
  const existing = await Course.create(input('EXISTING', { prerequisites: [deleted._id], prerequisiteCodes: ['DELETED'] }));
  await rejected([row('DELETED', 'Do not restore'), row('NEW')], /Row 2: Course DELETED has been deleted/);
  await rejected([row('NEW', 'Invalid', 'DELETED')], /Row 2: Prerequisite DELETED not found/);
  await importCourses(file([row('EXISTING', 'Existing edited', 'DELETED')]));
  assert.equal((await Course.findById(existing._id)).name, 'Existing edited');
  assert.equal((await Course.findById(deleted._id)).isDeleted, true);
  await importCourses(file([row('EXISTING')]));
  await rejected([row('EXISTING', 'Do not add deleted prerequisite', 'DELETED')], /Row 2: Prerequisite DELETED not found/);
});

test('an insertion failure rolls back preceding course updates and prerequisite version changes', async t => {
  const base = await Course.create(input('BASE'));
  await Course.create(input('EXISTING', { prerequisites: [base._id], prerequisiteCodes: ['BASE'] }));
  const before = await snapshot();
  t.mock.method(Course, 'create', async () => { throw new Error('Simulated insert failure'); });
  await assert.rejects(importCourses(file([row('EXISTING', 'Do not save', 'BASE'), row('NEW')])), /Simulated insert failure/);
  assert.deepEqual(await snapshot(), before);
});

test('legacy major CSV headers retain compatible faculty designation and clear incompatible designation', async () => {
  const existing = await Course.create(input('EXISTING'));
  const legacy = major => Buffer.from('code,name,creditHours,courseType,major,recommendedSemester,offeringSeason,prerequisites\nEXISTING,Legacy CSV,6,core,' + major + ',1,Winter,');
  await importCourses(legacy('CS'));
  assert.equal((await Course.findById(existing._id)).facultyMajor, 'CS');
  await importCourses(legacy('DMET'));
  const updated = await Course.findById(existing._id);
  assert.equal(updated.major, 'DMET'); assert.equal(updated.facultyMajor, undefined);
});

test('administrator upload endpoints preview and confirm updates; other roles remain forbidden', async () => {
  await Course.create(input('EXISTING'));
  const admin = await User.create({ fullName: 'Import Administrator', email: 'csv.admin@guc.edu.eg', password: 'fixture', role: 'Administrator' });
  const coordinator = await User.create({ fullName: 'Import Coordinator', email: 'csv.coordinator@guc.edu.eg', password: 'fixture', role: 'Coordinator' });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const upload = async (path, actor) => {
      const body = new FormData();
      body.append('file', new Blob([file([row('EXISTING', 'Uploaded update'), row('NEW')])], { type: 'text/csv' }), 'courses.csv');
      const headers = actor ? { Authorization: 'Bearer ' + jwt.sign({}, process.env.JWT_SECRET, { subject: actor.id }) } : {};
      const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/course-catalogue' + path, { method: 'POST', headers, body });
      return { status: response.status, data: await response.json() };
    };
    for (const path of ['/import/preview', '/import']) {
      assert.equal((await upload(path, coordinator)).status, 403);
      assert.equal((await upload(path)).status, 401);
    }
    const preview = await upload('/import/preview', admin);
    assert.equal(preview.status, 200, JSON.stringify(preview.data));
    assert.equal(preview.data.updated, 1); assert.equal(preview.data.created, 1);
    assert.equal((await Course.findOne({ code: 'EXISTING' })).name, 'EXISTING');
    assert.equal(await Course.countDocuments(), 1);
    const applied = await upload('/import', admin);
    assert.equal(applied.status, 200, JSON.stringify(applied.data));
    assert.deepEqual(applied.data, { success: true, count: 2, created: 1, updated: 1 });
    assert.equal((await Course.findOne({ code: 'EXISTING' })).name, 'Uploaded update');
    assert.equal(await Course.countDocuments(), 2);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
