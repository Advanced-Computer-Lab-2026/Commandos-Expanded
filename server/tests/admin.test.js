import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import app from '../server.js';
import { validateTerm, checkDeadline, assertTermEditable } from '../services/academicTermService.js';
import { validateCourse } from '../services/courseCatalogueService.js';
import { objectId, searchText } from '../utils/adminValidation.js';
import { adminErrorHandler } from '../middleware/adminErrorHandler.js';

const term = { name: 'Winter 2026', academicYear: '2026/2027', season: 'Winter', termStartDate: '2026-09-01', termEndDate: '2027-01-31', teachingStartDate: '2026-09-15', teachingEndDate: '2027-01-15', advisingDeadline: '2026-09-10T21:00:00Z', normalStudentSwapDeadline: '2026-09-30T21:00:00Z' };
const course = { code: 'csen 102', name: 'Computer Science', creditHours: 6, lectureHours: 2, tutorialHours: 2, labHours: 2, courseType: 'core', recommendedSemester: 1, offeringSeason: 'Winter', prerequisites: [] };
test('term includes all six dates and preserves schema fields', () => {
  const result = validateTerm(term);
  assert.equal(result.season, 'Winter');
  assert.equal(result.advisingDeadline.toISOString(), term.advisingDeadline.replace('Z', '.000Z'));
});
for (const [label, patch] of [['missing name', { name: '' }], ['invalid year', { academicYear: '2026/2028' }], ['invalid season', { season: 'Fall' }], ['reversed term', { termEndDate: '2026-08-01' }], ['teaching outside term', { teachingStartDate: '2026-08-01' }], ['invalid deadline', { advisingDeadline: 'not-a-date' }], ['deadline after term', { advisingDeadline: '2028-01-01' }]]) {
  test('term rejects ' + label, () => assert.throws(() => validateTerm({ ...term, ...patch }), { status: 400 }));
}
for (const [action, field] of [['advising', 'advisingDeadline'], ['swap', 'normalStudentSwapDeadline']]) {
  test(action + ' is blocked at and after deadline, and follows edited dates', () => {
    const at = new Date(term[field]);
    assert.doesNotThrow(() => checkDeadline(term, action, new Date(+at - 1)));
    assert.throws(() => checkDeadline(term, action, at), { status: 409 });
    assert.throws(() => checkDeadline(term, action, new Date(+at + 1)), { status: 409 });
    assert.doesNotThrow(() => checkDeadline({ ...term, [field]: new Date(+at + 1000) }, action, new Date(+at + 1)));
  });
}
test('course normalizes code and derives contact hours', () => {
  const result = validateCourse(course);
  assert.equal(result.code, 'CSEN 102'); assert.equal(result.totalHours, 6); assert.equal(result.faculty, 'MET');
});
test('invalid calendar days are rejected and the term end day is inclusive', () => {
  assert.throws(() => validateTerm({ ...term, advisingDeadline: '2026-02-30T10:00:00Z' }), { status: 400 });
  assert.doesNotThrow(() => validateTerm({ ...term, advisingDeadline: '2027-01-31T23:59:00Z' }));
});
test('term edits are permitted through the end day and blocked afterward', () => {
  assert.doesNotThrow(() => assertTermEditable(term, new Date('2027-01-31T23:59:59.999Z')));
  assert.throws(() => assertTermEditable(term, new Date('2027-02-01T00:00:00Z')), { status: 409 });
  assert.throws(() => assertTermEditable({ termEndDate: 'invalid' }), { status: 409 });
});
test('course credit hours must match component hours, including fractional hours', () => {
  assert.throws(() => validateCourse({ ...course, creditHours: 5 }), { status: 400 });
  assert.throws(() => validateCourse({ ...course, lectureHours: 3 }), { status: 400 });
  assert.doesNotThrow(() => validateCourse({ ...course, creditHours: 4.5, lectureHours: 1.5, tutorialHours: 1, labHours: 2 }));
});
for (const [label, patch] of [['negative hours', { creditHours: -1 }], ['invalid type', { courseType: 'optional' }], ['invalid semester', { recommendedSemester: 11 }], ['invalid major', { major: 'unlisted' }], ['inconsistent total', { totalHours: 100 }], ['invalid prerequisites', { prerequisites: ['not-an-id'] }], ['duplicate prerequisites', { prerequisites: ['a'.repeat(24), 'a'.repeat(24)] }]]) {
  test('course rejects ' + label, () => assert.throws(() => validateCourse({ ...course, ...patch }), { status: 400 }));
}
test('IDs and literal search resist malformed input', () => {
  assert.throws(() => objectId('bad'), { status: 400 });
  assert.equal(new RegExp(searchText('CSEN (102)')).test('CSEN (102)'), true);
  assert.throws(() => searchText({ $ne: null }), { status: 400 });
});
test('database errors return safe status and message', () => {
  let status, payload;
  const response = { status(code) { status = code; return this; }, json(body) { payload = body; } };
  adminErrorHandler({ name: 'MongoNetworkError', message: 'SECRET' }, {}, response, () => {});
  assert.equal(status, 503); assert.equal(JSON.stringify(payload).includes('SECRET'), false);
  adminErrorHandler({ code: 11000 }, {}, response, () => {});
  assert.equal(status, 409);
});
let server, base;
before(async () => { server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); base = 'http://127.0.0.1:' + server.address().port; });
after(() => new Promise(resolve => server.close(resolve)));
test('admin routes deny unauthenticated reads and writes', async () => {
  for (const path of ['/academic-terms', '/course-catalogue']) for (const method of ['GET', 'POST']) {
    const response = await fetch(base + '/api' + path, { method });
    assert.equal(response.status, 401);
  }
});
test('invalid JSON returns safe 400', async () => {
  const response = await fetch(base + '/api/academic-terms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
  assert.equal(response.status, 400); assert.equal((await response.json()).stack, undefined);
});
