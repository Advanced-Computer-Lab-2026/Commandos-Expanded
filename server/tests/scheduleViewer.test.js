import { test, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import { viewSchedule, findEligibleSwapGroups } from '../services/findEligibleSwapGroupsService.js';

const student = new mongoose.Types.ObjectId();
const other = new mongoose.Types.ObjectId();
const term = new mongoose.Types.ObjectId();
const course = new mongoose.Types.ObjectId();
function fixture(overrides = {}) {
  return { student, term, scheduleType: 'Standard', status: 'Processed', selectedCourses: [{ course, courseCode: 'CS101' }],
    assignedSlots: [{ course, day: 'Saturday', startTime: '08:00', endTime: '09:00' }], ...overrides };
}
function query(value) {
  return { select() { return this; }, populate() { return this; }, async lean() { return value; } };
}
function setup(schedule = fixture()) {
  mock.method(AcademicTerm, 'findOne', filter => { assert.deepEqual(filter, { isCurrent: true }); return query({ _id: term }); });
  mock.method(Schedule, 'findOne', filter => { assert.equal(String(filter.term), String(term)); return query(schedule); });
}
afterEach(() => mock.restoreAll());

test('viewer scopes to current term and supplies course labels for Saturday slots', async () => {
  setup();
  const result = await viewSchedule(student, String(student), 'Normal Student');
  assert.equal(result.assignedSlots[0].courseCode, 'CS101');
  assert.equal(result.assignedSlots[0].day, 'Saturday');
});
test('viewer rejects another student before querying the database', async () => {
  await assert.rejects(viewSchedule(student, String(other), 'Normal Student'), { status: 403 });
});
test('viewer rejects malformed IDs', async () => {
  await assert.rejects(viewSchedule(student, 'invalid', 'Normal Student'), { status: 400 });
});
test('missing current-term schedule returns 404', async () => {
  setup(null);
  await assert.rejects(viewSchedule(student, String(student), 'Normal Student'), { status: 404 });
});
test('normal students cannot view drafts', async () => {
  setup(fixture({ status: 'Draft' }));
  await assert.rejects(viewSchedule(student, String(student), 'Normal Student'), { status: 403 });
});
test('advising students cannot view drafts', async () => {
  setup(fixture({ status: 'Draft', scheduleType: 'Advising' }));
  await assert.rejects(viewSchedule(student, String(student), 'Advising Student'), { status: 403 });
});
test('swaps select processed current-term candidates and match course identities', async () => {
  setup();
  mock.method(Schedule, 'find', filter => {
    assert.equal(String(filter.term), String(term));
    assert.equal(filter.status, 'Processed');
    assert.equal(String(filter.student.$ne), String(student));
    return query([fixture({ student: other }), fixture({ selectedCourses: [{ course: new mongoose.Types.ObjectId() }] })]);
  });
  const result = await findEligibleSwapGroups(student);
  assert.equal(result.length, 1);
  assert.equal(result[0].assignedSlots[0].courseCode, 'CS101');
});
