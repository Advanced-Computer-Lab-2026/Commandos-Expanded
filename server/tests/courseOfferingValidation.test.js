import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { validateOfferingEligibility, offeringEligibilityFeedback, defaultOfferingGroups } from '../utils/offeringValidation.js';
import { validateOfferingEligibility as validateClient, offeringEligibilityFeedback as clientFeedback } from '../../client/src/utils/offeringValidation.js';
import { validateCourse, importCourses } from '../services/courseCatalogueService.js';
import { readCurriculum } from '../scripts/curriculumData.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import AcademicTerm from '../models/AcademicTerm.js';
import User from '../models/User.js';
import offeringRoutes from '../routes/courseOfferingRoutes.js';

const catalogueError = 'Selected major and semester do not match the course catalogue requirements.';
const parityError = season => season + ' term offerings can only be assigned to ' + (season === 'Winter' ? 'odd' : 'even') + '-numbered semesters.';
const parityInvalid = (season, semester) => season === 'Winter' ? semester % 2 === 0 : season === 'Spring' && semester % 2 === 1;
function check(input, expectedMessage = '') {
  const feedback = offeringEligibilityFeedback(input);
  assert.deepEqual(feedback, clientFeedback(input), JSON.stringify(input));
  assert.equal(feedback.message, expectedMessage, JSON.stringify(input));
  for (const validate of [validateOfferingEligibility, validateClient]) {
    if (expectedMessage) assert.throws(() => validate(input), { status: 400, message: expectedMessage });
    else assert.doesNotThrow(() => validate(input));
  }
}
const selections = (course, season, semester, majors) => ({ term: { season }, course, selectedSemesters: [semester], selectedMajors: majors });
const coreRows = [
  [1, 'Both', 'MATH103 CHEMP102 CHEMt102 PHYS101'],
  [2, 'Both', 'MATH203 PHYS202 CSEN202 ELCT201'],
  [3, 'Both', 'MATH301 PHYSP301 PHYSt301 ELCT301 CSEN301'],
  [4, 'Both', 'MATH401 CSEN403 CSIS402 CSEN401 ELCT401 COMM401'],
  [5, 'Both', 'MATH501 DMET501 CSEN501 CSEN503 CSEN605'], [5, 'MET', 'CSEN502'],
  [6, 'Both', 'CSEN601 CSEN602 MNGT601 DMET602'], [6, 'MET', 'CSEN603 CSEN604'], [6, 'DMET', 'DMET601 DMET603'],
  [7, 'Both', 'CSEN701'], [7, 'MET', 'CSEN702 CSEN703 CSEN704'], [7, 'DMET', 'DMET702 DMET703 DMET704 DMET706'],
  [9, 'Both', 'DMET901'], [9, 'MET', 'CSEN901 CSEN903'], [9, 'DMET', 'DMET902 DMET904'],
  [10, 'Both', 'HUMA1001'], [10, 'MET', 'CSEN1001 CSEN1002 CSEN1003'], [10, 'DMET', 'DMET1001 DMET1002 DMET1003'],
];
for (const [assignedSemester, assignedMajor, codes] of coreRows) {
  for (const code of codes.split(' ')) {
    test('core curriculum: ' + code + ' enforces every semester, major and term combination', () => {
      // Contradictory catalogue placement must not override the supplied curriculum matrix.
      const course = { code, courseType: 'core', major: 'Both', recommendedSemester: 8 };
      for (const season of ['Winter', 'Spring']) for (let semester = 1; semester <= 10; semester++) {
        for (const majors of [['MET'], ['DMET'], ['Both'], ['MET', 'DMET']]) {
          const match = semester === assignedSemester && (assignedMajor === 'Both' ? majors.includes('Both') || majors.length === 2 : majors.length === 1 && majors[0] === assignedMajor);
          check(selections(course, season, semester, majors), parityInvalid(season, semester) ? parityError(season) : match ? '' : catalogueError);
        }
      }
    });
  }
}
for (const code of ['EDPT201', 'ENGD301', 'AS102', 'SM101', 'CPS402', 'RPW401', 'DE101', 'DE202', 'DE303', 'DE404']) {
  test('universal: ' + code + ' accepts all parity-valid semesters and requires both majors', () => {
    for (const season of ['Winter', 'Spring', 'Summer']) for (let semester = 1; semester <= 10; semester++) {
      const input = selections({ code, courseType: 'core' }, season, semester, ['MET', 'DMET']);
      check(input, parityInvalid(season, semester) ? parityError(season) : '');
      input.selectedMajors = ['DMET'];
      check(input, parityInvalid(season, semester) ? parityError(season) : 'This course must be eligible for both majors (MET and DMET) in every selected semester.');
    }
  });
}
test('CSEN102 accepts Winter semester 1 and every even Spring semester only', () => {
  for (const season of ['Winter', 'Spring', 'Summer']) for (let semester = 1; semester <= 10; semester++) {
    const valid = season === 'Winter' && semester === 1 || season === 'Spring' && semester % 2 === 0;
    check(selections({ code: ' CSEN 102 ', courseType: 'core' }, season, semester, ['Both']), parityInvalid(season, semester) ? parityError(season) : valid ? '' : 'CSEN102 can only be offered in semester 1 during Winter or even-numbered semesters during Spring.');
  }
});
test('DMET502 pairs DMET with semester 5 and MET/CSEN with semester 7', () => {
  for (const season of ['Winter', 'Spring']) for (let semester = 1; semester <= 10; semester++) for (const major of ['MET', 'CSEN', 'CS', 'DMET', 'Both']) {
    const valid = major === 'DMET' ? semester === 5 : major !== 'Both' && semester === 7;
    check(selections({ code: 'DMET 502', courseType: 'core' }, season, semester, [major]), parityInvalid(season, semester) ? parityError(season) : valid ? '' : catalogueError);
  }
  check({ term: 'Winter', course: { code: 'DMET502' }, eligibleMajorGroups: [{ major: 'DMET', semester: 5 }, { major: 'CSEN', semester: 7 }] });
  check({ term: 'Winter', course: { code: 'DMET502' }, selectedSemesters: [5, 7], selectedMajors: ['MET', 'DMET'] }, catalogueError);
  assert.deepEqual(defaultOfferingGroups({ code: 'DMET502' }), [{ major: 'DMET', semester: 5 }, { major: 'CS', semester: 7 }]);
});
for (const assignedSemester of [9, 10]) for (const facultyMajor of ['BOTH', 'CSEN/DMET', 'MET', 'CSEN', 'DMET', 'MET/DMET']) {
  test('elective semester ' + assignedSemester + ' / ' + facultyMajor + ': full term and major matrix', () => {
    const course = { code: 'SENIOR' + assignedSemester, courseType: 'elective', facultyMajor, major: 'Both', recommendedSemester: assignedSemester };
    const joint = ['BOTH', 'CSEN/DMET'].includes(facultyMajor);
    const onlyDmet = ['DMET', 'MET/DMET'].includes(facultyMajor);
    for (const season of ['Winter', 'Spring', 'Summer']) for (let semester = 1; semester <= 10; semester++) {
      for (const majors of [['MET'], ['CSEN'], ['DMET'], ['Both'], ['MET', 'DMET']]) {
        const majorMatch = joint || majors.length === 1 && (onlyDmet ? majors[0] === 'DMET' : ['MET', 'CSEN'].includes(majors[0]));
        const valid = majorMatch && semester === assignedSemester && season === (assignedSemester === 9 ? 'Winter' : 'Spring');
        check(selections(course, season, semester, majors), parityInvalid(season, semester) ? parityError(season) : valid ? '' : catalogueError);
      }
    }
  });
}
test('Seminar is restricted to semester 10 in Spring, including electives labelled Seminar', () => {
  for (const courseType of ['core', 'elective']) for (const season of ['Winter', 'Spring', 'Summer']) for (let semester = 1; semester <= 10; semester++) {
    check(selections({ code: 'SEM1000', name: 'Seminar', courseType, facultyMajor: 'BOTH', recommendedSemester: 9 }, season, semester, ['Both']), parityInvalid(season, semester) ? parityError(season) : season === 'Spring' && semester === 10 ? '' : catalogueError);
  }
});
test('parity takes precedence over invalid majors or catalogue placement in all groups', () => {
  check({ term: 'Winter', course: { code: 'CSEN502' }, eligibleMajorGroups: [{ semester: 5, major: 'INVALID' }, { semester: 6, major: 'DMET' }] }, parityError('Winter'));
  check({ term: 'Spring', course: { courseType: 'elective', recommendedSemester: 9 }, selectedSemesters: [9], selectedMajors: [] }, parityError('Spring'));
});
test('malformed input and unknown elective metadata fail closed', () => {
  for (const semester of [0, 11, 1.5, true, null, '', 'abc']) check(selections({ code: 'EDPT201' }, 'Winter', semester, ['Both']), 'Semester must be an integer from 1 to 10.');
  for (const facultyMajor of [undefined, '', 'UNKNOWN', 'MET/BOTH']) check(selections({ code: 'ELECTIVE', courseType: 'elective', facultyMajor, recommendedSemester: 9 }, 'Winter', 9, ['Both']), catalogueError);
  for (const semester of [undefined, 6, 8]) check(selections({ courseType: 'elective', facultyMajor: 'BOTH', recommendedSemester: semester }, 'Winter', 9, ['Both']), catalogueError);
  check({ term: 'Winter', course: { code: 'EDPT201' }, selectedSemesters: [], selectedMajors: ['Both'] }, 'Add at least one eligible major and semester group.');
  check({ term: 'Winter', course: { code: 'EDPT201' }, selectedSemesters: [1], selectedMajors: [] }, catalogueError);
  check(selections({ code: 'EDPT201' }, 'Autumn', 1, ['Both']), 'Select an academic term.');
});
test('other courses use authoritative catalogue placement, and legacy elective designations remain usable', () => {
  check(selections({ code: 'NEWCORE', courseType: 'core', major: 'CS', recommendedSemester: 3 }, 'Winter', 3, ['CSEN']));
  check(selections({ code: 'NEWCORE', courseType: 'core', major: 'CS', recommendedSemester: 3 }, 'Winter', 5, ['MET']), catalogueError);
  check(selections({ code: 'LEGACY', courseType: 'elective', major: 'Both', recommendedSemester: 9 }, 'Winter', 9, ['MET', 'DMET']));
  check(selections({ code: 'LEGACY', courseType: 'elective', major: 'DMET', recommendedSemester: 10 }, 'Spring', 10, ['MET']), catalogueError);
});
test('real curriculum records produce valid offering defaults, including DMET502', async () => {
  const { courses } = await readCurriculum();
  for (const course of courses) {
    const groups = defaultOfferingGroups(course);
    check({ term: Number(groups[0].semester) % 2 ? 'Winter' : 'Spring', course, eligibleMajorGroups: groups });
  }
});
test('catalogue validates senior semesters and stores facultyMajor without widening exclusive courses', () => {
  for (const semester of [9, 10]) for (const facultyMajor of ['BOTH', 'CSEN/DMET', 'MET', 'DMET']) {
    const values = validateCourse({ code: 'ELECTIVE', name: 'Elective I', creditHours: 3, lectureHours: 3, courseType: 'elective', facultyMajor, recommendedSemester: semester, offeringSeason: semester === 9 ? 'Winter' : 'Spring' });
    assert.equal(values.facultyMajor, facultyMajor);
    assert.equal(values.major, ['BOTH', 'CSEN/DMET'].includes(facultyMajor) ? 'Both' : facultyMajor === 'MET' ? 'CS' : 'DMET');
    assert.equal(new Course(values).facultyMajor, facultyMajor);
  }
});

test('Req 22/25 authenticated POST and PUT persist valid selections and reject invalid updates without writes', { timeout: 30000 }, async () => {
  const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  let server;
  const previousSecret = process.env.JWT_SECRET;
  try {
    await mongoose.connect(db.getUri());
    await Promise.all([User.init(), Course.init(), CourseOffering.init(), AcademicTerm.init()]);
    process.env.JWT_SECRET = 'offering-validation-test-secret';
    const admin = await User.create({ fullName: 'Offering Administrator', email: 'offerings@guc.edu.eg', password: 'test-only-password', role: 'Administrator' });
    const token = jwt.sign({ sub: admin.id, sessionVersion: admin.sessionVersion ?? 0 }, process.env.JWT_SECRET);
    const app = express(); app.use(express.json()); app.use('/api/course-offerings', offeringRoutes);
    app.use((error, req, res, next) => res.status(error.status || 500).json({ message: error.message }));
    server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    const request = async (method, path, body) => {
      const result = await fetch('http://127.0.0.1:' + server.address().port + '/api/course-offerings' + path, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: result.status, body: await result.json() };
    };
    const termData = { academicYear: '2026/2027', termStartDate: new Date(), termEndDate: new Date(), teachingStartDate: new Date(), teachingEndDate: new Date(), advisingDeadline: new Date(), normalStudentSwapDeadline: new Date() };
    const winter = await AcademicTerm.create({ ...termData, name: 'Winter Validation', season: 'Winter' });
    const spring = await AcademicTerm.create({ ...termData, name: 'Spring Validation', season: 'Spring' });
    const metadata = { creditHours: 3, lectureHours: 3, totalHours: 3, major: 'Both', offeringSeason: 'All' };
    const records = await Promise.all([
      { code: 'JOINT9', facultyMajor: 'CSEN/DMET', recommendedSemester: 9, courseType: 'elective' },
      { code: 'JOINT10', facultyMajor: 'BOTH', recommendedSemester: 10, courseType: 'elective' },
      { code: 'EXCLUSIVE9', facultyMajor: 'DMET', major: 'DMET', recommendedSemester: 9, courseType: 'elective' },
      { code: 'DMET502', recommendedSemester: 5, courseType: 'core' },
      { code: 'CSEN102', recommendedSemester: 1, courseType: 'core' },
    ].map(course => Course.create({ ...metadata, ...course, name: course.code })));
    const lecture = { componentType: 'lecture', major: 'Both', groupNumber: 'G1', day: 'Sunday', startTime: '08:15', endTime: '09:45', room: 'H1', instructor: 'Test Lecturer', maxCapacity: 50 };
    const missingSlots = await request('POST', '', { course: records[0].id, term: winter.id, selectedSemesters: [9], selectedMajors: ['MET', 'DMET'], slots: [] });
    assert.equal(missingSlots.status, 400);
    assert.match(missingSlots.body.message, /required catalogue component: Lecture/);
    assert.equal(await CourseOffering.countDocuments(), 0);
    const winterJoint = await request('POST', '', { course: records[0].id, term: winter.id, selectedSemesters: [9], selectedMajors: ['MET', 'DMET'], slots: [lecture] });
    assert.equal(winterJoint.status, 201, JSON.stringify(winterJoint.body));
    assert.deepEqual(winterJoint.body.eligibleMajorGroups.map(group => group.major), ['CS', 'DMET']);
    const springJoint = await request('POST', '', { course: records[1].id, term: spring.id, eligibleMajorGroups: [{ major: 'Both', semester: 10 }], slots: [lecture] });
    assert.equal(springJoint.status, 201, JSON.stringify(springJoint.body));
    const count = await CourseOffering.countDocuments();
    const invalidCreates = [
      [{ course: records[0].id, term: spring.id, selectedSemesters: [9], selectedMajors: ['Both'] }, parityError('Spring')],
      [{ course: records[1].id, term: winter.id, selectedSemesters: [9], selectedMajors: ['Both'] }, catalogueError],
      [{ course: records[1].id, term: spring.id, selectedSemesters: [6], selectedMajors: ['Both'] }, catalogueError],
      [{ course: records[2].id, term: winter.id, selectedSemesters: [9], selectedMajors: ['MET'] }, catalogueError],
      [{ course: records[2].id, term: winter.id, selectedSemesters: [9], selectedMajors: ['Both'] }, catalogueError],
    ];
    for (const [body, message] of invalidCreates) {
      const result = await request('POST', '', body);
      assert.equal(result.status, 400); assert.equal(result.body.message, message); assert.ok(result.body.fields.length);
      assert.equal(await CourseOffering.countDocuments(), count);
    }
    for (const body of [{ eligibleMajorGroups: [{ major: 'Both', semester: 7 }] }, { term: spring.id, eligibleMajorGroups: [{ major: 'Both', semester: 9 }] }, { selectedSemesters: [9], selectedMajors: ['INVALID'] }]) {
      const before = await CourseOffering.findById(winterJoint.body._id).lean();
      assert.equal((await request('PUT', '/' + before._id, body)).status, 400);
      assert.deepEqual(await CourseOffering.findById(before._id).lean(), before);
    }
    const exclusive = await request('POST', '', { course: records[2].id, term: winter.id, selectedSemesters: [9], selectedMajors: ['DMET'], slots: [{ ...lecture, major: 'DMET', day: 'Monday' }] });
    assert.equal(exclusive.status, 201);
    for (const selectedMajors of [['MET'], ['Both']]) {
      const before = await CourseOffering.findById(exclusive.body._id).lean();
      const result = await request('PUT', '/' + exclusive.body._id, { selectedSemesters: [9], selectedMajors });
      assert.equal(result.status, 400); assert.equal(result.body.message, catalogueError);
      assert.deepEqual(await CourseOffering.findById(before._id).lean(), before);
    }
    for (const body of [{ term: winter.id, selectedSemesters: [9], selectedMajors: ['Both'] }, { selectedSemesters: [6], selectedMajors: ['Both'] }]) {
      const before = await CourseOffering.findById(springJoint.body._id).lean();
      assert.equal((await request('PUT', '/' + springJoint.body._id, body)).status, 400);
      assert.deepEqual(await CourseOffering.findById(before._id).lean(), before);
    }
    const subset = await request('PUT', '/' + winterJoint.body._id, { selectedSemesters: [9], selectedMajors: ['CSEN'], slots: winterJoint.body.slots.map(slot => ({ ...slot, major: 'CS' })) });
    assert.equal(subset.status, 200, JSON.stringify(subset.body));
    assert.deepEqual(subset.body.eligibleMajorGroups.map(group => group.major), ['CS']);
    const dual = await request('POST', '', { course: records[3].id, term: winter.id, slots: [{ ...lecture, day: 'Tuesday' }] });
    assert.equal(dual.status, 201); assert.deepEqual(dual.body.eligibleMajorGroups.map(({major, semester}) => ({major, semester})), [{major:'DMET',semester:5},{major:'CS',semester:7}]);
    assert.equal((await request('PUT', '/' + dual.body._id, { eligibleMajorGroups: [{ major: 'Both', semester: 5 }] })).status, 400);
    const csen102 = await request('POST', '', { course: records[4].id, term: winter.id, slots: [{ ...lecture, day: 'Wednesday' }] });
    assert.equal(csen102.status, 201);
    assert.equal((await request('PUT', '/' + csen102.body._id, { term: spring.id, eligibleMajorGroups: [{major:'Both',semester:2}] })).status, 200);
    const view = await request('GET', '/' + springJoint.body._id);
    assert.equal(view.status, 200, JSON.stringify(view.body));
    assert.equal(view.body.course.facultyMajor, 'BOTH');
    assert.deepEqual(view.body.eligibleMajorGroups.map(group => group.semester), [10]);
    // Catalogue import preserves joint/exclusive designations and senior placement.
    const csv = Buffer.from('code,name,creditHours,courseType,facultyMajor,recommendedSemester,offeringSeason\nIMPORTED9,Elective I,3,elective,CSEN/DMET,9,Winter\nIMPORTED10,Elective II,3,elective,MET/DMET,10,Spring');
    assert.equal((await importCourses(csv, { preview: true })).count, 2);
    await importCourses(csv);
    assert.equal((await Course.findOne({code:'IMPORTED9'})).major, 'Both');
    assert.equal((await Course.findOne({code:'IMPORTED9'})).faculty, 'MET');
    assert.equal((await Course.findOne({code:'IMPORTED9'})).facultyMajor, 'CSEN/DMET');
    assert.equal((await Course.findOne({code:'IMPORTED10'})).major, 'DMET');
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    if (previousSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previousSecret;
    await mongoose.disconnect(); await db.stop();
  }
});
