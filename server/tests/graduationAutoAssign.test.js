import test from 'node:test';
import assert from 'node:assert/strict';
import { autoAssignGraduationPlan } from '../../client/src/utils/autoAssignGraduationPlan.js';

const terms = ['Spring', 'Summer', 'Winter'].map((termSeason, index) => ({
  termSeason, academicYear: index === 2 ? '2027/2028' : '2026/2027', creditHourLimit: 6,
}));
const key = index => `${terms[index].academicYear}:${terms[index].termSeason}`;
const course = (id, hours, available, prerequisites = [], overrides = {}) => ({
  id, code: id, creditHours: hours, availableTerms: available.map(key), offeringSeason: 'All',
  prerequisiteCodes: prerequisites, ...overrides,
});
const solve = (courses, satisfiedPrerequisiteCodes = []) => autoAssignGraduationPlan({
  terms, remainingCourses: courses, satisfiedPrerequisiteCodes,
});
const position = (result, id) => result.termsPlan.findIndex(term => term.courses.some(row => row.course === id));

test('places prerequisites in earlier terms regardless of catalogue order', () => {
  const result = solve([course('A', 6, [1, 2], ['Z']), course('Z', 6, [0])]);
  assert.equal(position(result, 'Z'), 0);
  assert.equal(position(result, 'A'), 1);
  assert.equal(result.unassignedCourses.length, 0);
});

test('backtracks to fit every course instead of stopping after a greedy assignment', () => {
  const result = solve([course('A', 4, [0, 1]), course('B', 3, [0, 1]), course('C', 3, [0, 1])]);
  assert.equal(result.unassignedCourses.length, 0);
  assert.equal(position(result, 'B'), position(result, 'C'));
  assert.notEqual(position(result, 'A'), position(result, 'B'));
});

test('reports missing offerings and unavailable prerequisites without invalid assignments', () => {
  const result = solve([course('A', 3, []), course('B', 3, [0], ['missing']), course('C', 3, [0])]);
  assert.deepEqual(result.unassignedCourses.map(row => row.id), ['A', 'B']);
  assert.equal(position(result, 'C'), 0);
});

test('does not place prerequisites in the same term or allow cyclic prerequisites', () => {
  const result = solve([course('A', 3, [0]), course('B', 3, [0], ['A']),
    course('C', 3, [1], ['D']), course('D', 3, [0], ['C'])]);
  assert.equal(position(result, 'A'), 0);
  assert.deepEqual(result.unassignedCourses.map(row => row.id), ['B', 'C', 'D']);
});

test('uses satisfied prerequisites, enforces catalogue seasons and hour limits', () => {
  const result = solve([course('A', 6, [0], ['passed']), course('B', 1, [0]),
    course('C', 1, [1], [], { offeringSeason: 'Both' })], ['passed']);
  assert.equal(position(result, 'A'), 0);
  assert.equal(position(result, 'B'), -1);
  assert.equal(position(result, 'C'), -1);
});

test('only approved exit exams bypass offerings, prerequisites and taught-hour limits', () => {
  const result = solve([course('A', 9, [], ['missing'], { exitExamApproved: true }), course('B', 9, [])]);
  assert.deepEqual(result.termsPlan[0].courses, [{ course: 'A', isExitExam: true }]);
  assert.equal(position(result, 'B'), -1);
});

test('approved exit exams remain exams even when a regular taught placement is available', () => {
  const result = solve([course('A', 3, [0], [], { exitExamApproved: true })]);
  assert.equal(result.unassignedCourses.length, 0);
  assert.equal(result.termsPlan[0].courses[0].isExitExam, true);
});

test('bounded searches clearly report an incomplete search and never mutate context', () => {
  const courses = [course('A', 3, [0]), course('B', 3, [1])];
  const before = JSON.stringify(courses);
  const result = autoAssignGraduationPlan({ terms, remainingCourses: courses, satisfiedPrerequisiteCodes: [] }, 1);
  assert.equal(result.searchLimited, true);
  assert.equal(result.unassignedCourses.length, 1);
  assert.equal(JSON.stringify(courses), before);
});
