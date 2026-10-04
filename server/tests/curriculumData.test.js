import test from 'node:test';
import assert from 'node:assert/strict';
import { readCurriculum } from '../scripts/curriculumData.js';
import Course from '../models/Course.js';

test('curriculum imports unique real codes and all supported semesters without invented electives', async () => {
  const { courses, placeholders } = await readCurriculum();
  assert.equal(courses.length, 65);
  assert.equal(new Set(courses.map(c => c.code)).size, 65);
  assert.equal(placeholders.length, 9);
  assert.ok(courses.every(c => !/xxxx/i.test(c.code)));
  assert.ok(courses.some(c => c.recommendedSemester === 9));
  assert.ok(courses.some(c => c.recommendedSemester === 10));
  const codes = new Set(courses.map(c => c.code));
  for (const course of courses) {
    assert.equal(course.creditHours, course.lectureHours + course.tutorialHours + course.labHours);
    assert.ok(course.prerequisiteCodes.every(code => codes.has(code)));
    await new Course(course).validate();
  }
});

test('Computer Graphics duplicate retains its distinct major cohorts and uses six component hours', async () => {
  const { courses } = await readCurriculum();
  const graphics = courses.find(c => c.code === 'DMET 502');
  assert.equal(graphics.creditHours, 6);
  assert.equal(graphics.major, 'Both');
  assert.deepEqual(graphics.cohorts, [{ major: 'DMET', semester: 5 }, { major: 'CS', semester: 7 }]);
  assert.deepEqual(courses.find(c => c.code === 'DMET 703').prerequisiteCodes, ['DMET 603']);
});
