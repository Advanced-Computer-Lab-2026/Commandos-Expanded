import { test, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { validateSemesterSeason } from '../utils/semesterSeason.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import { createCourseOffering, updateCourseOffering } from '../controllers/courseOfferingController.js';
afterEach(() => mock.restoreAll());
test('Winter only accepts odd semesters; Spring only accepts even; Summer accepts both', () => {
  for (let semester = 1; semester <= 10; semester++) {
    assert.doesNotThrow(() => validateSemesterSeason(semester, 'Summer'));
    for (const season of ['Winter', 'Spring']) {
      if ((semester % 2 === 1) === (season === 'Winter')) assert.doesNotThrow(() => validateSemesterSeason(semester, season));
      else assert.throws(() => validateSemesterSeason(semester, season), { status: 400 });
    }
  }
  for (const semester of [0, 11, 1.5]) assert.throws(() => validateSemesterSeason(semester, 'Winter'), {status:400});
});
function response() { return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; } }; }
test('offering creation rejects forged season and mismatched eligible semester before writes', async () => {
  mock.method(AcademicTerm, 'findById', async () => ({ season: 'Winter' }));
  mock.method(Course, 'findById', async () => ({ code: 'TEST', major: 'CS', recommendedSemester: 1 }));
  for (const body of [{season:'Spring'}, {season:'Winter', eligibleMajorGroups:[{semester:2}]}]) {
    const res = response();
    await createCourseOffering({body:{course:'course',term:'term',...body}},res);
    assert.equal(res.statusCode,400);
  }
});
test('offering updates validate against the stored term rather than submitted season', async () => {
  mock.method(CourseOffering.collection, 'findOne', async () => ({ slots: [] }));
  mock.method(CourseOffering, 'findById', async () => ({ term: 'term', course: 'course',
    eligibleMajorGroups: [], slots: Object.assign([], { toObject: () => [] }) }));
  mock.method(AcademicTerm, 'findById', async () => ({_id:'term', season:'Spring'}));
  const res = response();
  await updateCourseOffering({params:{id:'offering'},body:{season:'Winter',eligibleMajorGroups:[{semester:3}]}},res);
  assert.equal(res.statusCode,400);
  assert.match(res.body.message, /match the selected term/);
});
test('fixed-season course without explicit groups cannot bypass cohort parity', async () => {
  mock.method(AcademicTerm, 'findById', async () => ({season:'Winter'}));
  mock.method(Course, 'findById', async () => ({offeringSeason:'Spring',recommendedSemester:4}));
  const res = response();
  await createCourseOffering({body:{course:'course',term:'term',season:'Winter'}},res);
  assert.equal(res.statusCode,400);
});
