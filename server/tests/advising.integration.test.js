import ScheduleTemplate from '../models/ScheduleTemplate.js';
import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { mkdir, writeFile } from 'node:fs/promises';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import app from '../server.js';
import User from '../models/User.js';
import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import StudentPreference from '../models/StudentPreference.js';
import SwapRequest from '../models/SwapRequest.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import MandatoryRemovalRequest from '../models/MandatoryRemovalRequest.js';
import FinancialRecord from '../models/FinancialRecord.js';
import { getAnnualTranscript, saveMyPreferences } from '../services/advisingService.js';
import { deleteCourse } from '../services/courseCatalogueService.js';

// All synthetic fixtures live only in this isolated MongoDB; never use a production URI.
let mongod, server, base, f;
const originalSecret = process.env.JWT_SECRET;
before(async () => {
  process.env.JWT_SECRET = 'isolated-advising-integration-secret';
  mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongod.getUri());
  await Promise.all([User.init(), Course.init(), AcademicTerm.init(), Schedule.init(), StudentPreference.init(), MandatoryRemovalRequest.init(), FinancialRecord.init()]);
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
  if (originalSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = originalSecret;
});
beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map(collection => collection.deleteMany({})));
  const create = (name, role, extra = {}) => User.create({ fullName: name, email: `${name.toLowerCase()}@${role.includes('Student') ? 'student.' : ''}guc.edu.eg`, role, password: 'PRIVATE-PASSWORD', calendarSync: { accessToken: 'PRIVATE-TOKEN' }, ...extra });
  const [student, other, advisor, coordinator, admin, normal] = await Promise.all([
    create('Sara', 'Advising Student', { studentId: '64-12345', major: 'CS', currentSemester: 7, walletBalance: 500 }),
    create('Nour', 'Advising Student', { major: 'DMET', currentSemester: 4, academicStanding: 'Probation', walletBalance: 900 }),
    create('Alice', 'Advisor'), create('Cora', 'Coordinator'), create('Adam', 'Administrator'), create('Normal', 'Normal Student'),
  ]);
  const term = await AcademicTerm.create({ name: 'Test winter', academicYear: '2026/2027', season: 'Winter', isCurrent: true,
    termStartDate: new Date(Date.now() - 86400000), termEndDate: new Date(Date.now() + 90 * 86400000),
    teachingStartDate: new Date(), teachingEndDate: new Date(Date.now() + 80 * 86400000),
    advisingDeadline: new Date(Date.now() + 86400000), normalStudentSwapDeadline: new Date(Date.now() + 86400000) });
  const course = await Course.create({ code: 'CSEN 101', name: 'Introduction to Computer Science', creditHours: 6, totalHours: 6, courseType: 'core', offeringSeason: 'Winter' });
  f = { student, other, advisor, coordinator, admin, normal, term, course };
});
async function call(path, actor, method = 'GET', body, token) {
  const credential = token ?? (actor ? jwt.sign({ sub: String(actor._id), sessionVersion: actor.sessionVersion ?? 0 }, process.env.JWT_SECRET) : null);
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(credential ? { Authorization: `Bearer ${credential}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const type = response.headers.get('content-type') || '';
  const data = type.includes('application/pdf') ? Buffer.from(await response.arrayBuffer())
    : type.includes('application/json') ? await response.json() : await response.text();
  return { status: response.status, data, response };
}
const selected = suffix => `/advising/students/${f.student._id}${suffix}`;
function privateExcluded(data) { assert.doesNotMatch(JSON.stringify(data), /PRIVATE-|password|calendarSync|sessionVersion|resetPassword/); }
function pdfText(buffer) {
  const raw = buffer.toString('latin1'); let text = '';
  for (const match of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let stream;
    try { stream = inflateSync(Buffer.from(match[1], 'latin1')).toString('latin1'); } catch { continue; }
    for (const hex of stream.matchAll(/<([a-f\d]+)>/gi)) text += Buffer.from(hex[1], 'hex').toString('latin1');
  }
  return text;
}

test('Req 53 list returns only real advising students, paginates, escapes search, filters, and excludes private data', async () => {
  const list = await call('/advising/students', f.advisor);
  assert.equal(list.status, 200); assert.equal(list.data.total, 2); privateExcluded(list.data);
  assert.ok(list.data.items.some(row => row._id === String(f.student._id)));
  for (const query of ['search=Sara', 'search=64-12345', 'search=sara%40student.guc.edu.eg', 'major=CS&semester=7', 'standing=Probation'])
    assert.equal((await call(`/advising/students?${query}`, f.advisor)).data.total, 1);
  assert.equal((await call('/advising/students?search=.*', f.advisor)).data.total, 0);
  assert.equal((await call('/advising/students?major=CS&semester=4', f.advisor)).data.total, 0);
  const page = await call('/advising/students?limit=1&page=2', f.coordinator);
  assert.equal(page.data.items.length, 1); assert.equal(page.data.total, 2);
  for (const query of ['major=BAD', 'semester=11', 'limit=101', 'page=0']) assert.equal((await call(`/advising/students?${query}`, f.advisor)).status, 400);
});
test('Req 53 selected real User._id opens safe details for any Advisor and Coordinator', async () => {
  await User.updateOne({ _id: f.student._id }, { assignedAdvisor: f.coordinator._id });
  for (const actor of [f.advisor, f.coordinator]) {
    const result = await call(selected(''), actor);
    assert.equal(result.status, 200); assert.equal(result.data.student.id, String(f.student._id)); privateExcluded(result.data);
  }
  assert.equal((await call('/advising/students/bad', f.advisor)).status, 400);
  assert.equal((await call('/advising/students/' + 'f'.repeat(24), f.advisor)).status, 404);
  assert.equal((await call(`/advising/students/${f.normal._id}`, f.advisor)).status, 404);
});
for (const role of ['student', 'other', 'normal']) test(`staff advising APIs block ${role}`, async () => {
  for (const path of ['/advising/students', '/advising/terms', selected(''), selected('/preferences'), selected('/draft-context'), selected('/mandatory-candidates')])
    assert.equal((await call(path, f[role])).status, 403);
});
test('auth rejects absent, invalid, expired, revoked and inactive sessions before accessing data', async () => {
  assert.equal((await call('/financial/me/wallet')).status, 401);
  assert.equal((await call('/financial/me/wallet', null, 'GET', undefined, 'bad')).status, 401);
  const expired = jwt.sign({ sub: String(f.student._id) }, process.env.JWT_SECRET, { expiresIn: -1 });
  assert.equal((await call('/financial/me/wallet', null, 'GET', undefined, expired)).status, 401);
  await User.updateOne({ _id: f.student._id }, { sessionVersion: 1 });
  assert.equal((await call('/financial/me/wallet', f.student)).status, 401);
  await User.updateOne({ _id: f.student._id }, { sessionVersion: 0, isActive: false });
  assert.equal((await call('/financial/me/wallet', f.student)).status, 401);
});

async function transcriptRows() {
  await User.updateOne({ _id: f.student._id }, { completedCourses: [
    { course: f.course._id, courseCode: 'CSEN 101', grade: 'A', academicYear: '2025/2026', season: 'Winter', creditHours: 6 },
    { course: f.course._id, grade: 'B+', academicYear: '2025/2026', season: 'Spring', creditHours: 5 },
    { course: f.course._id, grade: 'C', academicYear: '2025/2026', season: 'Summer', creditHours: 4 },
    { course: f.course._id, grade: 'D', academicYear: '2025/2026', season: 'First Makeup', creditHours: 3 },
    { course: f.course._id, grade: 'C+', academicYear: '2025/2026', season: 'Second Makeup', creditHours: 2 },
    { course: f.course._id, courseCode: 'OTHER YEAR', grade: 'F', academicYear: '2026/2027', season: 'Winter', creditHours: 1 },
  ] });
}
test('Req 56 real available years and canonical annual rows isolate all seasons and makeup results', async () => {
  await transcriptRows();
  assert.deepEqual((await call('/advising/me/transcript-years', f.student)).data.years, ['2026/2027', '2025/2026']);
  const result = await call('/advising/me/transcript?year=2025%2F2026', f.student);
  assert.equal(result.status, 200); assert.equal(result.data.courses.length, 5);
  assert.deepEqual(result.data.courses.map(row => row.season), ['Winter', 'Spring', 'Summer', 'First Makeup', 'Second Makeup']);
  assert.deepEqual(result.data.courses.map(row => row.creditHours), [6, 5, 4, 3, 2]);
  assert.equal(result.data.courses[1].courseCode, f.course.code); assert.equal(result.data.courses[1].courseName, f.course.name);
  privateExcluded(result.data);
  assert.deepEqual(result.data, JSON.parse(JSON.stringify(await getAnnualTranscript(f.student, String(f.student._id), '2025/2026'))));
});
test('Req 55 includes attempt-only years and deduplicates legacy results without losing makeup attempts', async () => {
  await transcriptRows();
  await User.updateOne({ _id: f.student._id }, { academicResults: [
    { course: f.course._id, courseCode: 'CSEN 101', grade: 'A', academicYear: '2025/2026', season: 'Winter', creditHours: 6, outcome: 'Passed' },
    { courseCode: 'ATTEMPT ONLY', courseName: 'Attempt course', grade: 'F', academicYear: '2024/2025', season: 'Spring', creditHours: 3, outcome: 'Failed' },
    { courseCode: 'ATTEMPT ONLY', courseName: 'Attempt course', grade: 'F', academicYear: '2024/2025', season: 'First Makeup', creditHours: 3, outcome: 'Failed' },
    { courseCode: 'ATTEMPT ONLY', courseName: 'Attempt course', grade: 'U', academicYear: '2024/2025', season: 'Second Makeup', creditHours: 3, outcome: 'Unattended' },
  ] });
  assert.deepEqual((await call('/advising/me/transcript-years', f.student)).data.years, ['2026/2027', '2025/2026', '2024/2025']);
  assert.equal((await call('/advising/me/transcript?year=2025%2F2026', f.student)).data.courses.length, 5);
  for (const actor of [f.student, f.advisor, f.coordinator]) {
    const path = actor === f.student ? '/advising/me' : `/advising/students/${f.student._id}`;
    const rows = (await call(`${path}/transcript?year=2024%2F2025`, actor)).data.courses;
    assert.deepEqual(rows.map(row => row.outcome), ['Failed', 'Failed', 'Unattended']);
    const pdf = await call(`${path}/transcript.pdf?year=2024%2F2025`, actor);
    assert.equal(pdf.status, 200);
    assert.ok(pdfText(pdf.data).includes('ATTEMPT ONLY'));
  }
  assert.equal((await call(`/advising/students/${f.student._id}/transcript?year=2024%2F2025`, f.other)).status, 403);
});
for (const role of ['advisor', 'coordinator']) test(`Req 56 ${role} reads and downloads selected student annual transcript`, async () => {
  await transcriptRows();
  assert.equal((await call(selected('/transcript?year=2025%2F2026'), f[role])).status, 200);
  assert.equal((await call(selected('/transcript.pdf?year=2025%2F2026'), f[role])).status, 200);
  assert.equal((await call(selected('/transcript-years'), f[role])).status, 200);
});
test('Req 56 rejects other student, disallowed roles, malformed years and unattended years', async () => {
  await transcriptRows();
  for (const suffix of ['/transcript?year=2025%2F2026', '/transcript.pdf?year=2025%2F2026']) {
    for (const actor of [f.other, f.normal]) assert.equal((await call(selected(suffix), actor)).status, 403);
    assert.equal((await call(selected(suffix), f.student)).status, 200);
  }
  for (const year of ['', '2025', '2025/2027', '2025-2026', '[object Object]']) assert.equal((await call(`/advising/me/transcript?year=${encodeURIComponent(year)}`, f.student)).status, 400);
  assert.equal((await call('/advising/me/transcript?year=2020%2F2021', f.student)).status, 404);
  assert.deepEqual((await call('/advising/me/transcript-years', f.other)).data.years, []);
});
test('Req 56 displayed JSON and PDF contain identical canonical rows, selected year, no private fields, and safe filename', async () => {
  await transcriptRows();
  const displayed = (await call('/advising/me/transcript?year=2025%2F2026', f.student)).data;
  const result = await call('/advising/me/transcript.pdf?year=2025%2F2026', f.student);
  assert.equal(result.status, 200); assert.equal(result.data.subarray(0, 4).toString(), '%PDF');
  const text = pdfText(result.data);
  assert.ok(text.includes(displayed.academicYear)); assert.ok(text.includes(displayed.student.fullName));
  for (const row of displayed.courses) {
    for (const field of ['courseCode', 'courseName', 'season', 'grade']) assert.ok(text.includes(row[field]), `${field}: ${row[field]}`);
    assert.ok(text.includes(`Season: ${row.season} | Grade: ${row.grade} | Credit hours: ${row.creditHours}`));
  }
  assert.ok(!text.includes('OTHER YEAR')); assert.ok(!text.includes('PRIVATE-'));
  assert.match(result.response.headers.get('content-disposition'), /transcript-64-12345-2025-2026\.pdf/);
  assert.equal(result.response.headers.get('cache-control'), 'no-store');
});
test('Req 56 multipage PDF preserves all annual rows and long titles', async () => {
  await Course.updateOne({ _id: f.course._id }, { name: 'Stored course with a long name that wraps across the annual transcript content area and retains its full title' });
  const courses = Array.from({ length: 100 }, (_, index) => ({ course: f.course._id, courseCode: `ROW-${index}`, academicYear: '2025/2026', season: 'Winter', grade: 'B', creditHours: index % 8 + 1 }));
  await User.updateOne({ _id: f.student._id }, { completedCourses: courses });
  const data = (await call('/advising/me/transcript?year=2025%2F2026', f.student)).data;
  assert.equal(data.courses.length, 100);
  const pdf = (await call('/advising/me/transcript.pdf?year=2025%2F2026', f.student)).data;
  assert.ok((pdf.toString('latin1').match(/\/Type \/Page\b/g) || []).length > 1);
  const text = pdfText(pdf); for (const row of courses) assert.ok(text.includes(row.courseCode));
  assert.ok(text.includes(data.courses[0].courseName));
  if (process.env.ADVISING_PDF_QA_DIR) {
    await mkdir(process.env.ADVISING_PDF_QA_DIR, { recursive: true });
    await writeFile(`${process.env.ADVISING_PDF_QA_DIR}/multipage-transcript.pdf`, pdf);
  }
});
test('Req 56 missing course or year data is represented honestly without invented grades/names', async () => {
  await User.updateOne({ _id: f.student._id }, { completedCourses: [{ course: new mongoose.Types.ObjectId(), courseCode: 'MISSING', academicYear: '2025/2026' }, { courseCode: 'UNCLASSIFIED', grade: 'B' }] });
  const years = await call('/advising/me/transcript-years', f.student); assert.equal(years.data.unclassifiedRows, 1);
  const result = await call('/advising/me/transcript?year=2025%2F2026', f.student);
  assert.equal(result.data.courses[0].courseName, null); assert.equal(result.data.courses[0].grade, null); assert.equal(result.data.courses.length, 1);
});

test('Req 54–56 academicResults-only years, all outcomes, retakes and legacy duplicates agree across history, transcript and PDF', async () => {
  const attempt = (season, grade, outcome) => ({ course: f.course._id, courseCode: f.course.code,
    academicYear: '2025/2026', season, grade, outcome, creditHours: 6 });
  const rows = [attempt('Winter', 'F', 'Failed'), attempt('Spring', 'U', 'Unattended'),
    attempt('Summer', 'W', 'Withdrawn'), attempt('First Makeup', 'I', 'Incomplete'), attempt('Second Makeup', 'C', 'Passed')];
  await User.updateOne({ _id: f.student._id }, { academicResults: rows, completedCourses: [rows[4]],
    failedCourses: [f.course._id], unattendedCourses: [f.course._id] });
  for (const actor of [f.student, f.advisor, f.coordinator]) {
    const path = actor === f.student ? '/advising/me' : `/advising/students/${f.student._id}`;
    assert.deepEqual((await call(`${path}/transcript-years`, actor)).data.years, ['2025/2026']);
    const transcript = (await call(`${path}/transcript?year=2025%2F2026`, actor)).data;
    assert.equal(transcript.courses.length, 5);
    assert.deepEqual(transcript.groups.map(group => group.season), ['Winter', 'Spring', 'Summer', 'First Makeup', 'Second Makeup']);
    assert.ok(transcript.groups.every(group => group.courses.length === 1));
    const history = await call(`/academic-history/${f.student._id}`, actor);
    assert.equal(history.status, 200); assert.equal(history.data.completed.length, 1);
    assert.equal(history.data.student.completedHours, 6); assert.deepEqual(history.data.transcript, transcript.courses);
    const pdf = pdfText((await call(`${path}/transcript.pdf?year=2025%2F2026`, actor)).data);
    for (const row of rows) assert.ok(pdf.includes(`Result: ${row.outcome}`));
    privateExcluded(transcript);
  }
  const mandatory = await call(selected('/mandatory-candidates'), f.coordinator);
  assert.deepEqual(mandatory.data.candidates, [], 'a recorded pass clears stale failed/unattended IDs');
  const details = await call(selected(''), f.advisor);
  assert.equal(details.data.student.completedCoursesCount, 1); assert.equal(details.data.student.failedCoursesCount, 0);
});

test('merged student details retain schedule workflow alongside canonical academic counts', async () => {
  await User.updateOne({ _id: f.student._id }, { workflowStatus: 'Not Started',
    failedCourses: [f.course._id], academicResults: [
      { courseCode: f.course.code, grade: 'F', academicYear: '2025/2026', season: 'Winter', creditHours: 6, outcome: 'Failed' },
      { courseCode: f.course.code, grade: 'C', academicYear: '2025/2026', season: 'Second Makeup', creditHours: 6, outcome: 'Passed' },
    ] });
  const schedule = await Schedule.create({ student: f.student._id, term: f.term._id,
    scheduleType: 'Advising', status: 'Ready for Student Review', allowedCreditHours: 34 });
  for (const actor of [f.advisor, f.coordinator]) {
    const result = await call(selected(''), actor);
    assert.equal(result.status, 200);
    assert.equal(result.data.student.workflowStatus, 'Ready for Student Review');
    assert.equal(result.data.student.blockingStep, 'Awaiting Student Review');
    assert.equal(result.data.student.lastUpdate, schedule.updatedAt.toISOString());
    assert.equal(result.data.student.completedCoursesCount, 1);
    assert.equal(result.data.student.failedCoursesCount, 0);
    privateExcluded(result.data);
  }
  const list = await call('/advising/students?status=Ready%20for%20Student%20Review', f.coordinator);
  assert.equal(list.data.total, 1);
  assert.equal(list.data.items[0]._id, String(f.student._id));
  assert.equal((await call(selected('/mandatory-candidates'), f.coordinator)).data.candidates.length, 0);
});

test('Req 61 result-only failures and unattended outcomes resolve codes; missing courses are reported and approved removals stay term-scoped', async () => {
  const extra = await Course.create({ code: 'CSEN 202', name: 'Unattended', creditHours: 4, totalHours: 4, courseType: 'core', offeringSeason: 'Spring' });
  await User.updateOne({ _id: f.student._id }, { academicResults: [
    { courseCode: f.course.code, grade: 'F', creditHours: 6, academicYear: '2025/2026', season: 'Winter', outcome: 'Failed' },
    { course: extra._id, courseCode: extra.code, grade: 'U', creditHours: 4, academicYear: '2025/2026', season: 'Spring', outcome: 'Unattended' },
    { courseCode: 'MISSING', grade: 'F', creditHours: 3, academicYear: '2025/2026', season: 'Summer', outcome: 'Failed' },
  ] });
  await MandatoryRemovalRequest.create({ student: f.student._id, advisor: f.advisor._id, course: f.course._id,
    term: f.term._id, status: 'Approved', reasonCategory: 'Other', reasonDetails: 'Fixture' });
  const result = (await call(selected('/mandatory-candidates'), f.coordinator)).data;
  assert.equal(result.candidates.length, 2); assert.equal(result.issues.length, 1);
  assert.equal(result.candidates.find(row => row.code === f.course.code).mandatory, false);
  assert.equal(result.candidates.find(row => row.code === extra.code).mandatory, true);
  assert.equal((await call(selected(''), f.coordinator)).data.student.failedCoursesCount, 1, 'code-only recorded failure is included in the summary');
});

test('Req 54–56 unknown legacy grade/season does not grant credits and still appears in the year transcript and PDF', async () => {
  await User.updateOne({ _id: f.student._id }, { completedCourses: [
    { course: f.course._id, courseCode: f.course.code, academicYear: '2025/2026', creditHours: 6 },
    { courseCode: 'UNDATED', grade: 'B' },
  ] });
  const transcript = (await call('/advising/me/transcript?year=2025%2F2026', f.student)).data;
  assert.equal(transcript.groups.at(-1).season, 'Season not recorded');
  assert.equal(transcript.courses[0].outcome, null);
  const history = (await call('/academic-history/me', f.student)).data;
  assert.equal(history.student.completedHours, 0, 'undated known pass has unknown credits; missing grade earns none');
  assert.equal(history.completed.length, 1);
  const text = pdfText((await call('/advising/me/transcript.pdf?year=2025%2F2026', f.student)).data);
  assert.ok(text.includes('Season not recorded')); assert.ok(text.includes('Result: Not recorded'));
  for (const year of ['', '2025/2027']) assert.equal((await call(`/academic-history/me/transcript?year=${year}`, f.student)).status, 400);
});

test('academicResults retain deleted course details for both ID and cached-code references', async () => {
  for (const [index, reference] of [{ byId: true }, { byId: false }].entries()) {
    const course = await Course.create({ ...f.course.toObject(), _id: new mongoose.Types.ObjectId(), code: 'DELETED' + index });
    await User.updateOne({ _id: f.student._id }, { academicResults: [{ ...(reference.byId ? { course: course._id } : {}), courseCode: course.code,
      grade: 'F', academicYear: '2025/2026', season: 'Winter', creditHours: 6, outcome: 'Failed' }] });
    await assert.rejects(deleteCourse(String(course._id), { updatedAt: course.updatedAt.toISOString() }), { status: 409 });
    assert.equal((await Course.findById(course._id)).isDeleted, false);
    // Preserve coverage for history referencing records deleted before the guard existed.
    await Course.collection.updateOne({ _id: course._id }, { $set: { isDeleted: true, deletedAt: new Date() } });
    assert.equal((await Course.findById(course._id)).isDeleted, true);
    const history = await call('/academic-history/me', f.student);
    assert.equal(history.status, 200, JSON.stringify(history.data));
    assert.equal(history.data.transcript[0].courseCode, course.code);
    assert.equal(history.data.transcript[0].courseName, course.name);
  }
});

test('Req 61 invalid legacy course IDs remain visible as unavailable candidates without crashing history or advising', async () => {
  await User.collection.updateOne({ _id: f.student._id }, { $set: { failedCourses: ['invalid-reference'] } });
  const candidates = await call(selected('/mandatory-candidates'), f.coordinator);
  assert.equal(candidates.status, 200); assert.equal(candidates.data.candidates.length, 1);
  assert.equal(candidates.data.candidates[0].courseMissing, true);
  assert.equal(candidates.data.candidates[0].mandatory, true);
  assert.equal((await call('/academic-history/me', f.student)).status, 200);
});

test('Req 57 create/update persist all fields and category order atomically; refresh loads latest; Req 58 sees same data', async () => {
  const body = { preferredDays: ['Sunday'], avoidedDays: ['Friday'], desiredDaysOff: ['Saturday'], preferredGroups: ['G14'],
    preferredTimeRanges: [{ startTime: '08:30', endTime: '12:30' }], avoidedTimeRanges: [{ startTime: '14:00', endTime: '17:00' }], optionalNote: 'Morning',
    priorityOrder: ['optionalNote', 'preferredGroups', 'preferredDays', 'avoidedDays', 'desiredDaysOff', 'preferredTimeRanges', 'avoidedTimeRanges'] };
  const created = await call('/advising/me/preferences', f.student, 'PUT', body);
  assert.equal(created.status, 200, JSON.stringify(created.data)); assert.deepEqual(created.data.priorityOrder, body.priorityOrder);
  const persisted = await StudentPreference.findOne({ student: f.student._id, term: f.term._id }).lean();
  assert.deepEqual(persisted.priorityOrder, body.priorityOrder); assert.equal(persisted.optionalNote, 'Morning');
  for (const actor of [f.advisor, f.coordinator]) {
    const view = await call(selected('/preferences'), actor); assert.deepEqual(view.data.preference, created.data.preference); assert.deepEqual(view.data.priorityOrder, created.data.priorityOrder); assert.equal(view.data.availability.allowed, true); privateExcluded(view.data);
    assert.ok(view.data.preference.updatedAt);
  }
  const updated = await call('/advising/me/preferences', f.student, 'PUT', { preferredGroups: ['G15'], priorityOrder: ['preferredGroups'] });
  assert.equal(updated.status, 200); assert.deepEqual(updated.data.preference.preferredDays, []);
  assert.equal(await StudentPreference.countDocuments({ student: f.student._id }), 1);
  assert.deepEqual((await call('/advising/me/preferences', f.student)).data.preference.preferredGroups, ['G15']);
  assert.equal((await call('/advising/me/preferences', f.other)).data.preference, null);
});
test('Req 57 ownership fields rejected without persistence; validation errors never save', async () => {
  for (const body of [{ student: String(f.other._id) }, { term: String(f.term._id) }, { preferredDays: ['Funday'] }, { preferredDays: ['Sunday'], priorityOrder: [] }])
    assert.equal((await call('/advising/me/preferences', f.student, 'PUT', body)).status, 400);
  assert.equal(await StudentPreference.countDocuments(), 0);
});
for (const role of ['advisor', 'coordinator', 'normal', 'admin']) test(`student preferences and wallet block ${role}`, async () => {
  for (const path of ['/advising/me/preferences', '/financial/me/wallet', '/advising/me/transcript-years']) assert.equal((await call(path, f[role])).status, 403);
  assert.equal((await call('/advising/me/preferences', f[role], 'PUT', {})).status, 403);
});
test('Req 57 database-backed exact deadline boundary and abort if deadline passes during write', async () => {
  const deadline = new Date('2026-10-10T12:00:00Z');
  await AcademicTerm.updateOne({ _id: f.term._id }, { advisingDeadline: deadline });
  await saveMyPreferences(f.student, { optionalNote: 'Before' }, () => new Date(deadline.getTime() - 1));
  for (const delta of [0, 1]) await assert.rejects(saveMyPreferences(f.student, { optionalNote: 'Blocked' }, () => new Date(deadline.getTime() + delta)), { status: 409 });
  let clock = 0;
  await assert.rejects(saveMyPreferences(f.student, { optionalNote: 'Must roll back' }, () => new Date(deadline.getTime() + (++clock >= 3 ? 0 : -1))), { status: 409 });
  assert.equal((await StudentPreference.findOne({ student: f.student._id })).optionalNote, 'Before');
});
test('Req 57 no current or multiple current terms block ambiguous writes', async () => {
  await AcademicTerm.updateOne({ _id: f.term._id }, { isCurrent: false });
  assert.equal((await call('/advising/me/preferences', f.student, 'PUT', {})).status, 409);
  await AcademicTerm.updateOne({ _id: f.term._id }, { isCurrent: true });
  await AcademicTerm.create({ ...f.term.toObject(), _id: new mongoose.Types.ObjectId(), name: 'Ambiguous current term' });
  assert.equal((await call('/advising/me/preferences', f.student, 'PUT', {})).status, 409);
});
test('Req 58 no preferences never creates or blocks a schedule; selected persisted schedule context is real', async () => {
  const prefs = await call(selected('/preferences'), f.advisor); assert.equal(prefs.data.preference, null);
  assert.equal((await call(selected('/draft-context'), f.advisor)).data.schedule, null);
  assert.equal(await Schedule.countDocuments(), 0);
  const schedule = await Schedule.create({ student: f.student._id, term: f.term._id, scheduleType: 'Advising', allowedCreditHours: 34, version: 4,
    selectedCourses: [{ course: f.course._id, creditHours: 6 }] });
  const view = await call(selected('/draft-context'), f.coordinator);
  assert.equal(view.data.schedule._id, String(schedule._id)); assert.equal(view.data.schedule.version, 4);
  assert.equal(view.data.schedule.selectedCourses[0].course.name, f.course.name);
  assert.equal((await call(`/advising/students/${f.other._id}/draft-context`, f.advisor)).data.schedule, null);
});
test('Req 58 term isolation, legacy rank, latest timestamp and malformed term validation', async () => {
  const archived = await AcademicTerm.create({ ...f.term.toObject(), _id: new mongoose.Types.ObjectId(), name: 'Past term', isCurrent: false });
  await StudentPreference.create({ student: f.student._id, term: archived._id, preferredDays: ['Monday'], priorityRank: 3 });
  assert.equal((await call(selected('/preferences'), f.advisor)).data.preference, null);
  const view = await call(selected(`/preferences?termId=${archived._id}`), f.coordinator);
  assert.deepEqual(view.data.preference.preferredDays, ['Monday']); assert.equal(view.data.priorityOrderAvailable, false);
  assert.equal(view.data.preference.priorityRank, 3); assert.ok(view.data.preference.updatedAt);
  for (const suffix of ['/preferences', '/mandatory-candidates', '/draft-context']) assert.equal((await call(selected(`${suffix}?termId=bad`), f.advisor)).status, 400);
});

test('Req 61 failed/unattended dedupe; approved removal scopes to exact student and term; pending/rejected remain mandatory', async () => {
  const extra = await Course.create({ code: 'CSEN 202', name: 'Second', creditHours: 4, totalHours: 4, courseType: 'core', offeringSeason: 'Spring' });
  await User.updateOne({ _id: f.student._id }, { failedCourses: [f.course._id, f.course._id], unattendedCourses: [f.course._id, extra._id] });
  const input = { student: f.student._id, advisor: f.advisor._id, course: f.course._id, term: f.term._id, reasonCategory: 'Other', reasonDetails: 'Test removal' };
  await MandatoryRemovalRequest.create({ ...input, student: f.other._id, status: 'Approved' });
  await MandatoryRemovalRequest.create({ ...input, term: new mongoose.Types.ObjectId(), status: 'Approved' });
  await MandatoryRemovalRequest.create({ ...input, status: 'Pending' });
  await MandatoryRemovalRequest.create({ ...input, course: extra._id, status: 'Rejected' });
  let result = await call(selected('/mandatory-candidates'), f.advisor);
  assert.equal(result.data.candidates.length, 2); assert.ok(result.data.candidates.every(row => row.mandatory));
  assert.deepEqual(result.data.candidates[0].reasons, ['Failed', 'Unattended']);
  await MandatoryRemovalRequest.create({ ...input, status: 'Approved', reviewedAt: new Date() });
  result = await call(selected('/mandatory-candidates'), f.coordinator);
  assert.equal(result.data.candidates[0].mandatory, false); assert.equal(result.data.candidates[1].mandatory, true);
  assert.deepEqual((await call(`/advising/students/${f.other._id}/mandatory-candidates`, f.advisor)).data.candidates, []);
});

test('Req 89 own balance/ledger newest first, payment/refund nature, references and inferred resulting balances', async () => {
  const request = new mongoose.Types.ObjectId();
  await FinancialRecord.create([
    { student: f.student._id, request, amount: 100, recordType: 'Payment Receipt', settlementOption: 'Wallet', status: 'Completed', transactionReference: 'TX-OWN', createdAt: new Date('2026-10-01T12:00:00Z') },
    { student: f.student._id, request, amount: 50, recordType: 'Refund', settlementOption: 'Payment Gateway', status: 'Completed', transactionReference: 'REF-OWN', createdAt: new Date('2026-10-02T12:00:00Z') },
    { student: f.other._id, request, amount: 30, recordType: 'Refund', settlementOption: 'Wallet', createdAt: new Date('2026-10-03T12:00:00Z'), transactionReference: 'OTHER-PRIVATE' },
    { student: f.student._id, request, amount: 20, recordType: 'Payment Receipt', settlementOption: 'Payment Gateway' },
    { student: f.student._id, request, amount: 20, recordType: 'Deferred-Payment Confirmation', settlementOption: 'Deferred Installment', status: 'Deferred' },
  ]);
  const result = await call('/financial/me/wallet', f.student); assert.equal(result.status, 200); privateExcluded(result.data);
  assert.equal(result.data.balance, 500); assert.equal(result.data.openingBalance, 550); assert.equal(result.data.transactions.length, 2);
  assert.equal(result.data.transactions[0].type, 'Refund credit'); assert.equal(result.data.transactions[0].resultingBalance, 500);
  assert.equal(result.data.transactions[1].type, 'Payment debit'); assert.equal(result.data.transactions[1].resultingBalance, 450);
  assert.equal(result.data.transactions[1].paymentReference, 'TX-OWN'); assert.equal(result.data.transactions[1].requestId, String(request));
  assert.ok(!JSON.stringify(result.data).includes('OTHER-PRIVATE'));
  // Request parameters cannot select another student: this route always uses req.user.
  assert.deepEqual((await call(`/financial/me/wallet?student=${f.other._id}`, f.student)).data, result.data);
  assert.equal((await call(`/financial/students/${f.other._id}/wallet`, f.student)).status, 404);
});
test('Req 89 empty history displays own balance; invalid stored balance blocks, non-reconciling history is unavailable', async () => {
  const empty = await call('/financial/me/wallet', f.student); assert.deepEqual(empty.data.transactions, []); assert.equal(empty.data.balance, 500);
  await FinancialRecord.create({ student: f.student._id, request: new mongoose.Types.ObjectId(), amount: 600, recordType: 'Refund', settlementOption: 'Wallet' });
  const bad = await call('/financial/me/wallet', f.student); assert.equal(bad.status, 200); assert.equal(bad.data.historyAvailable, false); assert.equal(bad.data.transactions, null);
  await User.collection.updateOne({ _id: f.student._id }, { $set: { walletBalance: -1 } });
  assert.equal((await call('/financial/me/wallet', f.student)).status, 409);
});
test('Req 89 equal timestamps and refunded receipts without explicit refunds produce no invented balance history', async () => {
  const input = { student: f.student._id, request: new mongoose.Types.ObjectId(), amount: 100, recordType: 'Payment Receipt', settlementOption: 'Wallet', createdAt: new Date('2026-10-01T12:00:00Z') };
  await FinancialRecord.create([{ ...input }, { ...input }]);
  assert.equal((await call('/financial/me/wallet', f.student)).data.historyAvailable, false);
  await FinancialRecord.deleteMany({ student: f.student._id });
  await FinancialRecord.create({ ...input, status: 'Refunded' });
  assert.equal((await call('/financial/me/wallet', f.student)).data.historyAvailable, false);
});


test('expired advising deadline blocks HTTP preference create/update and direct model writes without changing saved preferences', async () => {
  const initial = await call('/advising/me/preferences', f.student, 'PUT', { optionalNote: 'Saved before deadline' });
  assert.equal(initial.status, 200);
  const before = await StudentPreference.findOne({ student: f.student._id }).lean();
  await AcademicTerm.updateOne({ _id: f.term._id }, { advisingDeadline: new Date(Date.now() - 1000) });
  const expired = await call('/advising/me/preferences', f.student);
  assert.equal(expired.status, 200);
  assert.equal(expired.data.availability.allowed, false);
  assert.match(expired.data.availability.reason, /deadline has passed/);
  for (const actor of [f.student, f.other]) {
    const rejected = await call('/advising/me/preferences', actor, 'PUT', { optionalNote: 'After deadline' });
    assert.equal(rejected.status, 409);
  }
  await assert.rejects(StudentPreference.updateOne({ _id: before._id }, { optionalNote: 'Bypass' }), { status: 409 });
  await assert.rejects(StudentPreference.create({ student: f.other._id, term: f.term._id, optionalNote: 'Bypass' }), { status: 409 });
  assert.deepEqual(await StudentPreference.findById(before._id).lean(), before);
  assert.equal(await StudentPreference.countDocuments({ student: f.other._id }), 0);
  await AcademicTerm.updateOne({ _id: f.term._id }, { advisingDeadline: new Date(Date.now() + 86400000) });
  assert.equal((await call('/advising/me/preferences', f.student)).data.availability.allowed, true);
  assert.equal((await call('/advising/me/preferences', f.student, 'PUT', { optionalNote: 'Reopened by admin' })).status, 200);
});

test('expired swap deadline preserves previews but rejects request creation/completion; advising slot changes also close', async () => {
  await User.updateOne({_id:f.normal._id},{$set:{major:'CS',currentSemester:1}});
  await ScheduleTemplate.create({term:f.term._id,major:'CS',semester:1,studyGroup:'G2',courseIds:[f.course._id],courseCodes:[f.course.code],slots:[],isPublished:true});
  const schedule = await Schedule.create({ student: f.normal._id, term: f.term._id, scheduleType: 'Standard', status: 'Processed', studyGroup: 'G1', selectedCourses:[{course:f.course._id,courseCode:f.course.code}], allowedCreditHours: 34 });
  const destination = await Schedule.create({ student: f.other._id, term: f.term._id, scheduleType: 'Standard', status: 'Processed', studyGroup: 'G2', allowedCreditHours: 34 });
  const input = { requesterStudent: f.normal._id, term: f.term._id, requesterGroup: 'G1', requesterSchedule: schedule._id, desiredGroups: ['G2'] };
  const open = await SwapRequest.create(input);
  const slotInput = { student: f.student._id, term: f.term._id, schedule: schedule._id, course: f.course._id, componentType: 'tutorial' };
  const change = await SlotChangeRequest.create(slotInput);
  await AcademicTerm.updateOne({ _id: f.term._id }, { advisingDeadline: new Date(Date.now() - 1000), normalStudentSwapDeadline: new Date(Date.now() - 1000) });
  const previews = await call('/eligible-swaps/eligible-swaps', f.normal);
  assert.equal(previews.status, 200);
  assert.equal(previews.data.availability.allowed, false);
  assert.equal(previews.data.items[0].studyGroup, 'G2');
  await assert.rejects(SwapRequest.create(input), { status: 409 });
  await assert.rejects(SwapRequest.findOneAndUpdate({ _id: open._id }, { status: 'Completed' }), { status: 409 });
  assert.equal((await SwapRequest.findById(open._id)).status, 'Open');
  assert.equal((await Schedule.findById(schedule._id)).studyGroup, 'G1');
  assert.equal((await Schedule.findById(destination._id)).studyGroup, 'G2');
  await assert.rejects(SlotChangeRequest.create(slotInput), { status: 409 });
  await assert.rejects(SlotChangeRequest.updateOne({ _id: change._id }, { status: 'Approved' }), { status: 409 });
  await SlotChangeRequest.updateOne({ _id: change._id }, { status: 'Withdrawn' });
  await SwapRequest.updateOne({ _id: open._id }, { status: 'Withdrawn' });
  assert.equal((await SlotChangeRequest.findById(change._id)).status, 'Withdrawn');
  await AcademicTerm.updateOne({ _id: f.term._id }, { normalStudentSwapDeadline: new Date(Date.now() + 86400000) });
  assert.equal((await call('/eligible-swaps/eligible-swaps', f.normal)).data.availability.allowed, true);
});

test('Sprint 1 blocks administrators from Req 55, 56, 58 and 61 through direct API requests', async () => {
  for (const suffix of ['transcript-years', 'transcript?year=2025%2F2026', 'transcript.pdf?year=2025%2F2026', 'preferences', 'mandatory-candidates', 'draft-context']) {
    const response = await call(`/advising/students/${f.student._id}/${suffix}`, f.admin);
    assert.equal(response.status, 403, suffix);
  }
});
