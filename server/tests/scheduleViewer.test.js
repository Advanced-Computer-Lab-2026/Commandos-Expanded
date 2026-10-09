import { test, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import User from '../models/User.js';
import { getMyRegisteredCourses, getMyProcessedSchedule } from '../services/studentScheduleViewService.js';
import { viewSchedule, findEligibleSwapGroups, listStudentSchedules } from '../services/findEligibleSwapGroupsService.js';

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
test('processed advising students can view their timetable and registrations', async () => {
  setup(fixture({ scheduleType: 'Advising', status: 'Processed', selectedCourses: [{ course, courseCode: 'CS101', creditHours: 6 }] }));
  const actor = { _id: student, role: 'Advising Student', workflowStatus: 'Processed' };
  assert.equal((await viewSchedule(student, String(student), actor.role)).status, 'Processed');
  const registered = await getMyRegisteredCourses(actor);
  assert.equal(registered.totalRegisteredHours, 6);
  assert.equal(registered.canExport, true);
  assert.ok(await getMyProcessedSchedule(actor));
});
for (const status of ['Draft', 'Reopened']) {
  test(`${status} advising students can view registered courses but not their timetable or export`, async () => {
    setup(fixture({ scheduleType: 'Advising', status, selectedCourses: [{ course, courseCode: 'CS101', creditHours: 6 }] }));
    const actor = { _id: student, role: 'Advising Student', workflowStatus: status };
    const registered = await getMyRegisteredCourses(actor);
    assert.equal(registered.courses[0].courseCode, 'CS101');
    assert.equal(registered.totalRegisteredHours, 6);
    assert.equal(registered.canExport, false);
    await assert.rejects(viewSchedule(student, String(student), actor.role), { status: 403 });
    await assert.rejects(getMyProcessedSchedule(actor), { status: 409 });
    await assert.rejects(getMyRegisteredCourses({ ...actor, role: 'Normal Student' }), { status: 403 });
  });
}
test('normal students cannot view reopened schedules', async () => {
  setup(fixture({ status: 'Reopened' }));
  await assert.rejects(viewSchedule(student, String(student), 'Normal Student'), { status: 403 });
});
test('swaps match courses and group before pagination in MongoDB', async () => {
  setup(fixture({studyGroup: 'G1'}));
  mock.method(Schedule, 'aggregate', async pipeline => {
    const filter = pipeline[0].$match;
    assert.equal(String(filter.term), String(term));
    assert.equal(filter.status, 'Processed');
    assert.equal(String(filter.student.$ne), String(student));
    assert.deepEqual(filter.studyGroup.$nin, [null, '', 'G1']);
    assert.equal(String(filter.$expr.$setEquals[1][0]), String(course));
    assert.equal(pipeline[2].$group._id, '$studyGroup');
    assert.equal(pipeline[4].$facet.items[0].$skip, 20);
    return [{ items: [fixture({studyGroup:'G2'})], total: [{count:21}] }];
  });
  mock.method(Schedule, 'populate', async items => items);
  const result = await findEligibleSwapGroups(student, {page:2});
  assert.equal(result.items.length, 1); assert.equal(result.total,21);
  assert.equal(result.items[0].assignedSlots[0].courseCode, 'CS101');
});
test('swap pagination validates inputs before database access', async () => {
  await assert.rejects(findEligibleSwapGroups(student, {limit:101}), {status:400});
});

test('staff roles receive course codes and component types for student timetables', async () => {
  setup(fixture({ scheduleType: 'Advising', assignedSlots: [{ course: { _id: course, code: 'CS101' }, componentType: 'tutorial' }] }));
  mock.method(User, 'exists', async () => ({ _id: student }));
  for (const role of ['Advisor', 'Coordinator', 'Administrator']) {
    const result = await viewSchedule(other, String(student), role);
    assert.equal(result.assignedSlots[0].courseCode, 'CS101');
    assert.equal(result.assignedSlots[0].componentType, 'tutorial');
  }
});
test('advisors cannot view normal students even through direct schedule URLs', async () => {
  mock.method(User, 'exists', async filter => {
    assert.equal(filter.role, 'Advising Student');
    return null;
  });
  mock.method(Schedule, 'findOne', () => { throw new Error('Must not read a normal schedule'); });
  await assert.rejects(viewSchedule(other, String(student), 'Advisor'), { status: 403 });
});
test('advisor schedule list and total exclude normal students and standard schedules', async () => {
  mock.method(AcademicTerm, 'findOne', () => query({ _id: term }));
  mock.method(User, 'find', filter => { assert.deepEqual(filter, { role: 'Advising Student' }); return query([{ _id: student }]); });
  const check = filter => {
    assert.deepEqual(filter.student.$in, [student]);
    assert.equal(filter.$or.length, 1);
    assert.equal(filter.$or[0].scheduleType, 'Advising');
  };
  mock.method(Schedule, 'find', filter => { check(filter); return { ...query([]), sort() { return this; }, skip() { return this; }, limit() { return this; } }; });
  mock.method(Schedule, 'countDocuments', async filter => { check(filter); return 0; });
  assert.equal((await listStudentSchedules({}, 'Advisor')).total, 0);
});
test('student timetable falls back to the populated catalogue code when the saved code is absent', async () => {
  setup(fixture({ selectedCourses: [{course:{_id:course,code:'CS101'}}] }));
  const result = await viewSchedule(student, String(student), 'Normal Student');
  assert.equal(result.assignedSlots[0].courseCode, 'CS101');
});
