import { test } from 'node:test';
import assert from 'node:assert/strict';
import { academicFutureMoveError, projectAcademicFuture } from '../../client/src/utils/academicFutureProjection.js';

const terms = [
  { key: 'current', creditLimit: 10 },
  { key: 'spring27', creditLimit: 10 },
  { key: 'winter27', creditLimit: 10 },
  { key: 'spring28', creditLimit: 10 },
];
const course = (key, fields = {}) => ({
  key, code: key, creditHours: 4, required: true, prerequisiteKeys: [],
  availableTerms: { spring27: 'Published', spring28: 'Projected' }, ...fields,
});
const placement = (projection, key) => projection.timeline.findIndex(term =>
  term.courses.some(item => item.key === key));

test('moving CA leaves ACL in its original term and does not fill the freed space', () => {
  const context = { terms, passedKeys: [], courses: [
    course('CA', { creditHours: 6, recommendedSemester: 6 }),
    course('OTHER', { recommendedSemester: 6 }),
    course('ACL', { recommendedSemester: 10 }),
  ] };
  const baseline = projectAcademicFuture(context);
  assert.equal(placement(baseline, 'CA'), 1);
  assert.equal(placement(baseline, 'ACL'), 3);
  const moved = projectAcademicFuture(context, { CA: { mode: 'take', termIndex: 3 } });
  assert.equal(placement(moved, 'CA'), 3);
  assert.equal(placement(moved, 'ACL'), 3);
  assert.equal(moved.timeline[1].credits, 4);
  assert.deepEqual(projectAcademicFuture(context), baseline);
});

test('over-capacity moves fail without displacing existing courses or changing other terms', () => {
  const context = { terms, passedKeys: [], courses: [
    course('EXISTING', { creditHours: 8, recommendedSemester: 6 }),
    course('MOVE', { creditHours: 6, recommendedSemester: 10 }),
  ] };
  const scenario = projectAcademicFuture(context, { MOVE: { mode: 'take', termIndex: 1 } });
  assert.equal(placement(scenario, 'EXISTING'), 1);
  assert.equal(placement(scenario, 'MOVE'), -1);
  assert.match(scenario.unplaced.find(item => item.key === 'MOVE').reason, /credit limit/);
});

test('postponing a prerequisite flags its dependent until the student moves it to a later term', () => {
  const context = { terms, passedKeys: [], courses: [
    course('PRE', { registered: true, registeredCreditHours: 4 }),
    course('ADV', { prerequisiteKeys: ['PRE'] }),
  ] };
  const postponed = { PRE: { mode: 'postpone', termIndex: 1 } };
  const scenario = projectAcademicFuture(context, postponed);
  assert.equal(placement(scenario, 'PRE'), 1);
  assert.equal(placement(scenario, 'ADV'), -1);
  assert.match(scenario.unplaced.find(item => item.key === 'ADV').reason, /earlier term/);
  assert.equal(scenario.graduationTermIndex, -1);
  const repaired = projectAcademicFuture(context, { ...postponed, ADV: { mode: 'take', termIndex: 3 } });
  assert.equal(placement(repaired, 'ADV'), 3);
  assert.equal(repaired.requiredUnplaced, 0);
});

test('courses cannot move before or into the same term as their prerequisite', () => {
  const context = { terms, passedKeys: [], courses: [
    course('PRE'), course('ADV', { prerequisiteKeys: ['PRE'] }),
  ] };
  for (const termIndex of [0, 1]) {
    const scenario = projectAcademicFuture(context, { ADV: { mode: 'take', termIndex } });
    assert.equal(placement(scenario, 'ADV'), -1);
  }
  const later = projectAcademicFuture(context, { ADV: { mode: 'take', termIndex: 3 } });
  assert.equal(placement(later, 'ADV'), 3);
});

test('dropping a course never brings a later course forward', () => {
  const context = { terms, passedKeys: [], courses: [
    course('FIRST', { creditHours: 8, recommendedSemester: 6 }),
    course('LATER', { creditHours: 6, recommendedSemester: 10 }),
  ] };
  const scenario = projectAcademicFuture(context, { FIRST: { mode: 'drop' } });
  assert.equal(placement(scenario, 'LATER'), 3);
  assert.equal(scenario.timeline[1].courses.length, 0);
});

test('move validation rejects earlier and same-term prerequisites without changing the scenario', () => {
  const context = { terms, passedKeys: [], courses: [
    course('PRE', { name: 'Foundation' }), course('ADV', { prerequisiteKeys: ['PRE'] }),
  ] };
  const scenario = projectAcademicFuture(context);
  const snapshot = structuredClone(scenario);
  for (const termIndex of [0, 1]) {
    assert.match(academicFutureMoveError(context, scenario, 'ADV', { mode: 'take', termIndex }), /Complete PRE — Foundation in an earlier term/);
    assert.deepEqual(scenario, snapshot);
  }
  assert.equal(academicFutureMoveError(context, scenario, 'ADV', { mode: 'take', termIndex: 3 }), null);
});

test('move validation rejects unplaced prerequisites and accepts passed prerequisites', () => {
  const context = { terms, passedKeys: [], courses: [
    course('PRE'), course('ADV', { prerequisiteKeys: ['PRE'] }),
  ] };
  const dropped = projectAcademicFuture(context, { PRE: { mode: 'drop' } });
  assert.match(academicFutureMoveError(context, dropped, 'ADV', { mode: 'take', termIndex: 3 }), /earlier term/);
  assert.equal(academicFutureMoveError({ ...context, passedKeys: ['PRE'] }, dropped, 'ADV', { mode: 'take', termIndex: 1 }), null);
});

test('moving a prerequisite cannot make an existing dependent course invalid', () => {
  const context = { terms, passedKeys: [], courses: [
    course('PRE', { availableTerms: { spring27: 'Published', winter27: 'Projected', spring28: 'Projected' } }),
    course('ADV', { prerequisiteKeys: ['PRE'] }),
  ] };
  const scenario = projectAcademicFuture(context);
  assert.match(academicFutureMoveError(context, scenario, 'PRE', { mode: 'take', termIndex: 3 }), /must remain in an earlier term than ADV/);
  assert.match(academicFutureMoveError(context, scenario, 'PRE', { mode: 'postpone', termIndex: 3 }), /must remain/);
  assert.equal(academicFutureMoveError(context, scenario, 'PRE', { mode: 'take', termIndex: 2 }), null);
  assert.equal(academicFutureMoveError(context, scenario, 'PRE', { mode: 'drop' }), null);
});

test('adding or moving a course over the allowance is rejected without changing the plan', () => {
  for (const required of [false, true]) {
    const context = { terms, passedKeys: [], courses: [
      course('EXISTING', { creditHours: 8, recommendedSemester: 6 }),
      course('ADD', { creditHours: 4, recommendedSemester: 10, required }),
    ] };
    const scenario = projectAcademicFuture(context);
    const snapshot = structuredClone(scenario);
    const error = academicFutureMoveError(context, scenario, 'ADD', { mode: 'take', termIndex: 1 });
    assert.match(error, /12 credits, exceeding its allowance of 10 credits/);
    assert.match(error, /Only 2 credits are available/);
    assert.deepEqual(scenario, snapshot);
  }
});

test('allowance checks use the current scenario, allow the exact limit and do not double count a course', () => {
  const context = { terms, passedKeys: [], courses: [
    course('EXISTING', { creditHours: 6 }),
    course('ADDED', { required: false }),
    course('NEXT', { required: false }),
  ] };
  const baseline = projectAcademicFuture(context);
  assert.equal(academicFutureMoveError(context, baseline, 'ADDED', { mode: 'take', termIndex: 1 }), null);
  const scenario = projectAcademicFuture(context, { ADDED: { mode: 'take', termIndex: 1 } });
  assert.match(academicFutureMoveError(context, scenario, 'NEXT', { mode: 'take', termIndex: 1 }), /14 credits, exceeding/);
  assert.equal(academicFutureMoveError(context, scenario, 'ADDED', { mode: 'take', termIndex: 1 }), null);
});

test('postponing a registered course also checks the destination allowance', () => {
  const context = { terms, passedKeys: [], courses: [
    course('REGISTERED', { registered: true, registeredCreditHours: 6, creditHours: 6 }),
    course('EXISTING', { creditHours: 8 }),
  ] };
  const scenario = projectAcademicFuture(context);
  assert.match(academicFutureMoveError(context, scenario, 'REGISTERED', { mode: 'postpone', termIndex: 1 }), /14 credits, exceeding/);
});
