import ScheduleTemplate from '../models/ScheduleTemplate.js';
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
    assignedSlots: [{ course, componentType:'lecture',groupNumber:'G1', day: 'Saturday', startTime: '08:00', endTime: '09:00' }], ...overrides };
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
for (const status of ['Draft']) {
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

for (const patch of [{ status: 'Reopened' }, { status: 'Draft', reopeningReason: 'Correct allocation' },
  { status: 'Draft', processedAt: new Date() }]) {
  test(`reopening hides registered courses until review-ready: ${JSON.stringify(patch)}`, async () => {
    setup(fixture({ scheduleType: 'Advising', ...patch }));
    const actor = { _id: student, role: 'Advising Student' };
    await assert.rejects(getMyRegisteredCourses(actor), { status: 403 });
    await assert.rejects(viewSchedule(student, String(student), actor.role), { status: 403 });
    await assert.rejects(getMyProcessedSchedule(actor), { status: 409 });
  });
}
test('normal students cannot view reopened schedules', async () => {
  setup(fixture({ status: 'Reopened' }));
  await assert.rejects(viewSchedule(student, String(student), 'Normal Student'), { status: 403 });
});
test('swaps match the course-code set on published cohort templates before pagination', async () => {
 setup(fixture({studyGroup:'G1',tutorialNumber:'1'}));
 mock.method(User,'findById',()=>query({major:'CS',currentSemester:3}));
 mock.method(ScheduleTemplate,'find',filter=>{
  assert.equal(String(filter.term),String(term));assert.equal(filter.isPublished,true);
  assert.equal(filter.major,'CS');assert.equal(filter.semester,3);
  assert.deepEqual(filter.$expr.$setEquals[1],['CS101']);
  return query(Array.from({length:21},(_,index)=>({_id:new mongoose.Types.ObjectId(),term,studyGroup:'G'+(index+2),courseIds:[{_id:course,code:'CS101'}],courseCodes:['CS101'],slots:[]})));
 });
 const result=await findEligibleSwapGroups(student,{page:2});
 assert.equal(result.items.length,1);assert.equal(result.total,21);assert.equal(result.items[0].studyGroup,'G22');
});
test('swap pagination validates inputs before database access', async () => {
  await assert.rejects(findEligibleSwapGroups(student, {limit:101}), {status:400});
});

test('staff roles receive course codes and component types for student timetables', async () => {
  setup(fixture({ scheduleType: 'Advising', assignedSlots: [{ course: { _id: course, code: 'CS101' }, componentType: 'tutorial',groupNumber:'G1',tutorialNumber:'10' }] }));
  mock.method(User, 'exists', async () => ({ _id: student }));
  for (const role of ['Advisor', 'Coordinator', 'Administrator']) {
    const result = await viewSchedule(other, String(student), role);
    assert.equal(result.assignedSlots[0].courseCode, 'CS101');
    assert.equal(result.assignedSlots[0].componentType, 'tutorial');
  }
});
test('all staff roles can view normal student meeting numbers',async()=>{
 setup(fixture({tutorialNumber:'10',assignedSlots:[{course,componentType:'lab',groupNumber:'G1',tutorialNumber:'10'}]}));
 for(const role of ['Advisor','Coordinator','Administrator']){
  const result=await viewSchedule(other,String(student),role);
  assert.equal(result.tutorialNumber,'10');assert.equal(result.assignedSlots[0].groupNumber,'G1');assert.equal(result.assignedSlots[0].tutorialNumber,'10');
 }
});
test('advisor schedule lists include both normal and advising schedules',async()=>{
 mock.method(AcademicTerm,'findOne',()=>query({_id:term}));
 const check=filter=>{assert.equal(filter.$or.length,2);assert.equal(filter.$or[0].scheduleType,'Standard');assert.equal(filter.$or[1].scheduleType,'Advising');assert.equal(filter.student,undefined);};
 mock.method(Schedule,'find',filter=>{check(filter);return {...query([]),sort(){return this;},skip(){return this;},limit(){return this;}};});
 mock.method(Schedule,'countDocuments',async filter=>{check(filter);return 0;});
 assert.equal((await listStudentSchedules({},'Advisor')).total,0);
});
test('student timetable falls back to the populated catalogue code when the saved code is absent', async () => {
  setup(fixture({ selectedCourses: [{course:{_id:course,code:'CS101'}}] }));
  const result = await viewSchedule(student, String(student), 'Normal Student');
  assert.equal(result.assignedSlots[0].courseCode, 'CS101');
});

test('advising students can view validated review-ready schedules with multiple meetings',async()=>{
 setup(fixture({scheduleType:'Advising',status:'Ready for Student Review',validationIssues:[],selectedCourses:[{course:{_id:course,code:'CS101',lectureHours:2,tutorialHours:2,labHours:2}}],assignedSlots:[
 {course,slotId:other,courseOffering:other,componentType:'lecture',groupNumber:'G1',day:'Monday',startTime:'08:00',endTime:'09:00',room:'L'},
 {course,slotId:other,courseOffering:other,componentType:'lecture',groupNumber:'G1',day:'Tuesday',startTime:'08:00',endTime:'09:00',room:'L'},
 {course,slotId:other,courseOffering:other,componentType:'tutorial',groupNumber:'G1',tutorialNumber:'10',day:'Wednesday',startTime:'08:00',endTime:'09:00',room:'T'},
 {course,slotId:other,courseOffering:other,componentType:'lab',groupNumber:'G1',tutorialNumber:'10',day:'Thursday',startTime:'08:00',endTime:'09:00',room:'B'}]}));
 assert.equal((await viewSchedule(student,String(student),'Advising Student')).assignedSlots.length,4);
});

test('advising review visibility rejects validation issues and incomplete timetables',async()=>{
 for(const override of [{validationIssues:['Unresolved clash']},{validationIssues:[]}]){
  mock.restoreAll();setup(fixture({scheduleType:'Advising',status:'Ready for Student Review',selectedCourses:[{course:{_id:course,code:'CS101',lectureHours:2,tutorialHours:2}}],...override}));
  await assert.rejects(viewSchedule(student,String(student),'Advising Student'),{status:403});
 }
});
