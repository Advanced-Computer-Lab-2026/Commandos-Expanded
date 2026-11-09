import { test, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { offeringEligibilityError, validateOfferingEligibility, UNIVERSAL_OFFERING_CODES } from '../utils/offeringValidation.js';
import { offeringEligibilityError as clientError } from '../../client/src/utils/offeringValidation.js';
import { validateOfferingSetup } from '../services/courseOfferingService.js';
import { createCourseOffering, updateCourseOffering } from '../controllers/courseOfferingController.js';
import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
afterEach(() => mock.restoreAll());
const course = { code: 'NEWCORE301', major: 'CS', recommendedSemester: 3 };
const response = () => ({ statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; } });
test('all ten semesters enforce exact parity messages on server and client', () => {
  for (const semester of Array.from({ length: 10 }, (_, i) => i + 1)) {
    for (const season of ['Winter', 'Spring', 'Summer']) {
      const groups = [{ major: 'Both', semester }];
      const message = offeringEligibilityError({ code: 'EDPT201' }, season, groups);
      assert.equal(message, clientError({ code: 'EDPT201' }, season, groups));
      const invalid = season === 'Winter' && semester % 2 === 0 || season === 'Spring' && semester % 2 !== 0;
      assert.equal(message, invalid ? season + ' term offerings can only be assigned to ' + (season === 'Winter' ? 'odd' : 'even') + '-numbered semesters.' : '');
    }
  }
});
test('standard courses strictly match catalogue major and semester, with MET canonicalized', () => {
  assert.deepEqual(validateOfferingEligibility(course, 'Winter', [{ major: 'MET', semester: '3' }]), [{ major: 'CS', semester: 3 }]);
  for (const group of [{major:'DMET',semester:3},{major:'Both',semester:3},{major:'CS',semester:5}]) assert.throws(() => validateOfferingEligibility(course, 'Winter', [group]), {status:400,message:'Selected major and semester do not match the course catalogue requirements.'});
  assert.equal(offeringEligibilityError({...course,major:'Both'},'Winter',[{major:'CS',semester:3},{major:'DMET',semester:3}]),'');
  assert.notEqual(offeringEligibilityError({...course,major:'Both'},'Winter',[{major:'CS',semester:3}]),'');
});
test('CSEN102 accepts any even Spring semester and requires both majors per semester', () => {
  for (const semester of [2,4,6,8,10]) assert.equal(offeringEligibilityError({code:' CSEN 102 ',major:'CS',recommendedSemester:2},'Spring',[{major:'MET',semester},{major:'DMET',semester}]),'');
  assert.notEqual(offeringEligibilityError({code:'CSEN102'},'Summer',[{major:'Both',semester:2}]),'');
  assert.notEqual(offeringEligibilityError({code:'CSEN102'},'Spring',[{major:'CS',semester:2},{major:'DMET',semester:4}]),'');
});
test('CSEN102 also accepts Winter semester 1 while preserving parity and both-major eligibility', async () => {
  const firstSemesterCourse = { code: ' CSEN 102 ', major: 'CS', recommendedSemester: 1 };
  for (const semester of Array.from({ length: 10 }, (_, i) => i + 1)) {
    for (const season of ['Winter', 'Spring', 'Summer']) {
      const groups = [{ major: 'Both', semester }];
      const message = offeringEligibilityError(firstSemesterCourse, season, groups);
      assert.equal(message, clientError(firstSemesterCourse, season, groups));
      const valid = season === 'Winter' && semester === 1 || season === 'Spring' && semester % 2 === 0;
      assert.equal(message === '', valid);
    }
  }
  assert.deepEqual(validateOfferingEligibility(firstSemesterCourse, 'Winter', [{ major: 'MET', semester: 1 }, { major: 'DMET', semester: 1 }]), [{ major: 'CS', semester: 1 }, { major: 'DMET', semester: 1 }]);
  for (const major of ['MET', 'DMET']) assert.throws(() => validateOfferingEligibility(firstSemesterCourse, 'Winter', [{ major, semester: 1 }]), { status: 400 });
  assert.throws(() => validateOfferingEligibility(firstSemesterCourse, 'Winter', [{ major: 'Both', semester: 1 }, { major: 'Both', semester: 3 }]), { status: 400 });
  mock.method(AcademicTerm, 'findById', async () => ({ season: 'Winter', academicYear: '2026/2027' }));
  mock.method(Course, 'findById', async () => firstSemesterCourse);
  assert.deepEqual((await validateOfferingSetup({ courseId: 'course', termId: 'term' })).eligibleMajorGroups, [{ major: 'Both', semester: 1 }]);
});
test('every universal course allows any parity-valid semester only with both majors', () => {
  for (const code of UNIVERSAL_OFFERING_CODES) {
    for (const [season,semester] of [['Winter',9],['Spring',10],['Summer',2]]) {
      assert.equal(offeringEligibilityError({code,major:'CS',recommendedSemester:1},season,[{major:'Both',semester}]),'');
      assert.notEqual(offeringEligibilityError({code},season,[{major:'MET',semester}]),'');
    }
  }
});
test('empty, malformed and unsupported groups are rejected without throwing TypeError', () => {
  for (const groups of [null,{},[],[null],[{major:'None',semester:3}],[{major:'CS',semester:0}],[{major:'CS',semester:11}],[{major:'CS',semester:1.5}]]) assert.throws(() => validateOfferingEligibility(course,'Winter',groups), {status:400});
});
test('term is authoritative and omitted groups default to catalogue eligibility', async () => {
  mock.method(AcademicTerm,'findById',async () => ({season:'Winter',academicYear:'2026/2027'}));
  mock.method(Course,'findById',async () => course);
  assert.deepEqual((await validateOfferingSetup({courseId:'course',termId:'term'})).eligibleMajorGroups,[{major:'CS',semester:3}]);
  for (const data of [{season:'Spring'},{academicYear:'2025/2026'},{groups:[]}]) await assert.rejects(validateOfferingSetup({courseId:'course',termId:'term',...data}),{status:400});
});
test('POST and partial PUT reject forged eligibility before saving', async () => {
  mock.method(CourseOffering.collection, 'findOne', async () => ({ slots: [] }));
  mock.method(AcademicTerm,'findById',async () => ({_id:'term',season:'Winter',academicYear:'2026/2027'}));
  mock.method(Course,'findById',async () => course);
  const slots = []; slots.toObject = () => [];
  mock.method(CourseOffering,'findById',async () => ({course:'course',term:'term',slots,eligibleMajorGroups:[{major:'CS',semester:3}]}));
  for (const handler of [createCourseOffering,updateCourseOffering]) {
    for (const groups of [[{major:'CS',semester:2}],[{major:'DMET',semester:3}],[]]) {
      const res = response();
      await handler({params:{id:'offering'},body:{course:'course',term:'term',eligibleMajorGroups:groups}},res);
      assert.equal(res.statusCode,400);
      assert.ok(res.body.message);
    }
  }
});
