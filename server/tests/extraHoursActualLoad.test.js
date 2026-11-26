import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import FinancialRecord from '../models/FinancialRecord.js';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import app from '../server.js';
import User from '../models/User.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import { quoteAdditionalCourses } from '../utils/extraHoursQuote.js';
import { CORE_CURRICULUM, UNIVERSAL_OFFERING_CODES } from '../utils/offeringValidation.js';

let database, server, base, advisor, otherAdvisor, coordinator, student, term, course, offering, schedule;
const id = value => String(value?._id ?? value);
const savedSecret = process.env.JWT_SECRET;
const allCodes = [...new Set([...Object.entries(CORE_CURRICULUM).filter(([, row]) => ['CS', 'Both'].includes(row.major)).map(([code]) => code), ...UNIVERSAL_OFFERING_CODES, 'CSEN102'])];
const completions = (except = []) => allCodes.filter(code => !except.includes(code)).map(courseCode => ({ courseCode, grade: 'P', creditHours: 0, academicYear: '2025/2026', season: 'Winter' }));
const user = (name, role, fields = {}) => User.create({ fullName: name, email: `${name.toLowerCase()}@${role.includes('Student') ? 'student.' : ''}guc.edu.eg`, password: 'test-only', role, ...fields });
before(async () => {
  database = await MongoMemoryReplSet.create({ replSet: { count: 1 } }); await mongoose.connect(database.getUri());
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map(collection => collection.deleteMany({})));
  process.env.JWT_SECRET = 'advising-fixes-only';
  advisor = await user('Advisor', 'Advisor'); otherAdvisor = await user('OtherAdvisor', 'Advisor'); coordinator = await user('Coordinator', 'Coordinator');
  student = await user('Student', 'Advising Student', { studentType: 'Advising Student', studentId: '64-1234', assignedAdvisor: advisor._id, gpa: 2, major: 'CS', currentSemester: 7 });
  const day = 86400000, now = Date.now();
  term = await AcademicTerm.create({ name: 'Fixes term', academicYear: '2026/2027', season: 'Winter', isCurrent: true,
    termStartDate: new Date(now - day), termEndDate: new Date(now + 90 * day), teachingStartDate: new Date(now), teachingEndDate: new Date(now + 89 * day),
    advisingDeadline: new Date(now + 30 * day), normalStudentSwapDeadline: new Date(now + 30 * day) });
  course = await Course.create({ code: 'AUDIT701', name: 'Extra course', creditHours: 6, totalHours: 6, lectureHours: 0, recommendedSemester: 7, courseType: 'core', offeringSeason: 'Both' });
  offering = await CourseOffering.create({ course: course._id, term: term._id, academicYear: term.academicYear, season: term.season, isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 7 }] });
  schedule = await Schedule.create({ student: student._id, term: term._id, scheduleType: 'Advising', status: 'Draft', allowedCreditHours: 28, totalRegisteredHours: 25, remainingCreditHours: 3, selectedCourses: [{ course: new mongoose.Types.ObjectId(), courseCode: 'BASE701', creditHours: 25 }] });
});
after(async () => {
  await new Promise(resolve => server.close(resolve)); await mongoose.disconnect(); await database.stop();
  if (savedSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = savedSecret;
});
async function http(actor, path, method = 'GET', body) {
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${jwt.sign({ id: id(actor) }, process.env.JWT_SECRET)}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
}
const decide = (request, decision = 'Approved', note = 'Reviewed current eligibility') => http(coordinator, `/api/extra-hours/requests/${id(request)}/decide`, 'PATCH', { decision, note });

const requestBody=(rows=[course])=>({studentId:id(student),termId:id(term),courses:rows.map(row=>({courseId:id(row)}))});
const preview=(rows)=>http(advisor,'/api/extra-hours/requests/preview','POST',requestBody(rows));
const create=(rows)=>http(advisor,'/api/extra-hours/requests','POST',requestBody(rows));
const defer=request=>http(student,`/api/financial/me/extra-hours/${id(request)}/choice`,'POST',{choice:'Defer'});
const load=hours=>Schedule.updateOne({_id:schedule._id},{$set:{'selectedCourses.0.creditHours':hours,totalRegisteredHours:hours}});
async function extra(code,hours){const row=await Course.create({code,name:code,creditHours:hours,totalHours:hours,recommendedSemester:7,courseType:'core',offeringSeason:'Winter'});await CourseOffering.create({course:row._id,term:term._id,academicYear:term.academicYear,season:term.season,isPublished:true,eligibleMajorGroups:[{major:'CS',semester:7}]});return row;}

test('83 registered courses are excluded and rejected by ID or cached normalized code',async()=>{
  await Schedule.updateOne({_id:schedule._id},{$push:{selectedCourses:{course:course._id,courseCode:course.code,creditHours:6}}});
  const available=await http(advisor,`/api/extra-hours/available-courses?studentId=${id(student)}&termId=${id(term)}`);
  assert.equal(available.status,200);assert.equal(available.body.length,0);assert.equal((await preview()).body.eligible,false);assert.equal((await create()).status,409);
  await Schedule.updateOne({_id:schedule._id},{$set:{'selectedCourses.1.course':new mongoose.Types.ObjectId(),'selectedCourses.1.courseCode':'audit 701'}});
  assert.equal((await create()).status,409);assert.equal(await ExtraHoursRequest.countDocuments(),0);
});
test('83 Maya: actual 25 plus six course hours equals 31, three billable extra hours',async()=>{
  const result=await preview();assert.equal(result.body.eligible,true,JSON.stringify(result.body));const q=result.body.quote;
  assert.equal(q.registeredHours,25);assert.equal(q.standardAllowance,28);assert.equal(q.selectedCourseHours,6);assert.equal(q.projectedTotalHours,31);assert.equal(q.maxAllowed,31);assert.equal(q.extraHours,3);assert.equal(q.totalCost,2400);
  const created=await create();assert.equal(created.status,201,JSON.stringify(created.body));assert.equal(created.body.totalRequestedHours,3);assert.equal(created.body.requestedCourses[0].creditHours,6);assert.equal(created.body.requestedCourses[0].extraCreditHours,3);assert.equal(created.body.plannedOrdinaryHours,25);assert.equal((await Schedule.findById(schedule._id)).selectedCourses.length,1);
  const profile=await http(student,'/api/profile/me');assert.equal(profile.body.data.plannedOrdinaryHours,25);assert.equal(profile.body.data.plannedSemesterLoad,31);
});
test('83 totals use selected courses rather than an outdated cache',async()=>{
  await Schedule.updateOne({_id:schedule._id},{$set:{totalRegisteredHours:28}});assert.equal((await preview()).body.quote.registeredHours,25);
});
test('83 repeat pricing charges only three excess hours at EGP 1000',async()=>{
  await User.updateOne({_id:student._id},{$set:{failedCourses:[course._id]}});const result=await create();assert.equal(result.status,201,JSON.stringify(result.body));assert.equal(result.body.totalCost,3000);assert.equal(result.body.requestedCourses[0].extraCreditHours,3);
});
test('83 rejects totals above 31 and sends ordinary additions to course selection',async()=>{
  await load(26);assert.equal((await create()).status,400);assert.equal((await preview()).body.quote.projectedTotalHours,32);
  await load(22);const result=await preview();assert.equal(result.body.eligible,false);assert.equal(result.body.quote.extraHours,0);assert.match(result.body.message,/Select Schedule Courses/);assert.equal((await create()).status,400);
});
test('83 probation and unassigned students cannot request extra hours',async()=>{
  await User.updateOne({_id:student._id},{$set:{gpa:3.7}});assert.equal((await create()).status,400);
  await User.updateOne({_id:student._id},{$set:{gpa:2,assignedAdvisor:null}});assert.equal((await preview()).status,403);assert.equal((await create()).status,403);
});
test('87 stale quotes and newly registered courses block approval',async()=>{
  const created=(await create()).body;await load(24);assert.equal((await decide(created)).status,409);
  await load(25);await Schedule.updateOne({_id:schedule._id},{$push:{selectedCourses:{course:course._id,courseCode:course.code,creditHours:6}}});assert.equal((await decide(created)).status,409);
});
test('83/92 deferral adds six course hours but activates only three extra hours',async()=>{
  const request=(await create()).body;assert.equal((await decide(request)).status,200);const result=await defer(request);assert.equal(result.status,200,JSON.stringify(result.body));
  const updated=await Schedule.findById(schedule._id);assert.equal(updated.totalRegisteredHours,31);assert.equal(updated.extraCreditHours,3);assert.equal(updated.remainingCreditHours,0);assert.equal(updated.selectedCourses.find(row=>id(row.course)===id(course)).creditHours,6);const profile=await http(student,'/api/profile/me');assert.equal(profile.body.data.plannedOrdinaryHours,31);assert.equal(profile.body.data.plannedSemesterLoad,31);
  assert.equal((await FinancialRecord.findOne({request:request._id})).amount,2400);
});
test('83/91 wallet charges EGP 2400 for the full six-hour course addition',async()=>{
  await User.updateOne({_id:student._id},{$set:{walletBalance:10000}});const request=(await create()).body;assert.equal((await decide(request)).status,200);
  assert.equal((await http(student,`/api/financial/me/extra-hours/${id(request)}/choice`,'POST',{choice:'Pay Now'})).status,200);
  const result=await http(student,`/api/financial/me/extra-hours/${id(request)}/pay`,'POST',{method:'Wallet'});assert.equal(result.status,200,JSON.stringify(result.body));assert.equal((await User.findById(student._id)).walletBalance,7600);assert.equal((await Schedule.findById(schedule._id)).totalRegisteredHours,31);
  const receipt=await FinancialRecord.findOne({request:request._id,recordType:'Payment Receipt'});
  const reversed=await http(coordinator,`/api/financial/records/${id(receipt)}/reverse`,'POST',{reason:'Cancel this course before processing.'});assert.equal(reversed.status,200,JSON.stringify(reversed.body));
  const restored=await Schedule.findById(schedule._id);assert.equal(restored.totalRegisteredHours,25);assert.equal(restored.remainingCreditHours,3);assert.equal((await User.findById(student._id)).walletBalance,10000);
});
test('83 pending requests reserve full courses and retain pricing when settled in reverse order',async()=>{
  await load(27);await Course.updateOne({_id:course._id},{$set:{creditHours:2}});const other=await extra('EXTRA702',2);const first=(await create()).body;assert.equal(first.totalRequestedHours,1);const second=(await create([other])).body;assert.equal(second.totalRequestedHours,2);
  const a=await decide(first),b=await decide(second);assert.equal(a.status,200,JSON.stringify(a.body));assert.equal(b.status,200,JSON.stringify(b.body));
  const d=await defer(second),e=await defer(first);assert.equal(d.status,200,JSON.stringify(d.body));assert.equal(e.status,200,JSON.stringify(e.body));assert.equal((await Schedule.findById(schedule._id)).totalRegisteredHours,31);
  assert.equal((await create([await extra('EXTRA703',1)])).status,400);
});
test('83 activated requests count course credits only once',async()=>{
  await Course.updateOne({_id:course._id},{$set:{creditHours:4}});const first=(await create()).body;await decide(first);await defer(first);
  const result=await preview([await extra('EXTRA702',2)]);assert.equal(result.body.quote.registeredHours,29);assert.equal(result.body.quote.reservedHours,0);assert.equal(result.body.quote.projectedTotalHours,31);assert.equal(result.body.quote.extraHours,2);
});
test('83 ordinary allowance is consumed sequentially without invented fractional hours',()=>{
  const rows=quoteAdditionalCourses([{creditHours:6,pricePerHour:1000},{creditHours:4,pricePerHour:800}],3);
  assert.deepEqual(rows.map(row=>row.extraCreditHours),[3,4]);
  assert.deepEqual(rows.map(row=>row.subtotal),[3000,3200]);
  assert.ok(rows.every(row=>Number.isInteger(row.extraCreditHours)));
});

for(const smallFirst of [true,false]) test(`83 rejects a selected ordinary course even with a mandatory course consuming the budget (${smallFirst ? 'small first' : 'large first'})`,async()=>{
  await Course.updateOne({_id:course._id},{$set:{creditHours:4}});
  await User.updateOne({_id:student._id},{$set:{failedCourses:[course._id]}});
  const small=await extra('EXTRA702',2),rows=smallFirst ? [small,course] : [course,small];
  const result=await preview(rows);
  // Mandatory-first rules hide the optional course from ordinary selection,
  // but selecting it for extra hours must still fail its individual budget check.
  assert.equal(result.body.quote.projectedTotalHours,31);
  assert.equal(result.body.eligible,false);assert.match(result.body.message,/EXTRA702.*2 hours.*3 hours remaining/);
  const submitted=await create(rows);assert.equal(submitted.status,400);assert.equal(await ExtraHoursRequest.countDocuments(),0);
});

test('83 a selected course exactly matching remaining allowance must be registered normally',async()=>{
  await Course.updateOne({_id:course._id},{$set:{creditHours:3}});
  const result=await preview();assert.equal(result.body.eligible,false);
  assert.match(result.body.message,/AUDIT701.*3 hours.*3 hours remaining/);
  assert.equal((await create()).status,400);
});

test('83 unselected courses fitting the standard allowance do not block requests or approval',async()=>{
  await extra('EXTRA702',2);
  const result=await preview();assert.equal(result.body.eligible,true,JSON.stringify(result.body));
  const request=await create();assert.equal(request.status,201,JSON.stringify(request.body));
  const reviewed=await decide(request.body);assert.equal(reviewed.status,200,JSON.stringify(reviewed.body));
});

test('83 approval rechecks whether a selected course now fits the standard allowance',async()=>{
  const request=await create();assert.equal(request.status,201);
  await Course.updateOne({_id:course._id},{$set:{creditHours:2}});
  const reviewed=await decide(request.body);assert.equal(reviewed.status,409);assert.match(reviewed.body.message,/may be registered normally/);
  assert.equal((await ExtraHoursRequest.findById(request.body._id)).coordinatorDecision,'Pending');
});

test('83 selected courses fitting normally are rejected even when other selections are mandatory',async()=>{
  await User.updateOne({_id:student._id},{$set:{failedCourses:[course._id]}});
  await extra('EXTRA702',2);
  assert.equal((await preview()).body.eligible,true);
  await Course.updateOne({_id:course._id},{$set:{creditHours:2}});
  const result=await preview();assert.equal(result.body.eligible,false);
  assert.match(result.body.message,/AUDIT701.*may be registered normally/);
});

test('83 ordinary gate ignores unpublished courses and unmet prerequisites',async()=>{
  const fitting=await extra('EXTRA702',2);
  await CourseOffering.updateOne({course:fitting._id},{$set:{isPublished:false}});
  assert.equal((await preview()).body.eligible,true);
  await CourseOffering.updateOne({course:fitting._id},{$set:{isPublished:true}});
  await Course.updateOne({_id:fitting._id},{$set:{prerequisiteCodes:['MISSING101']}});
  assert.equal((await preview()).body.eligible,true);
});

test('83 a supported one-year graduate may reach 34 but cannot exceed it',async()=>{
  await User.updateOne({_id:student._id},{$set:{currentSemester:9,completedCourses:completions()}});
  const ordinary=await extra('BASE901',24);await Schedule.updateOne({_id:schedule._id},{$set:{selectedCourses:[{course:ordinary._id,courseCode:ordinary.code,creditHours:24}],totalRegisteredHours:24}});
  await Course.updateOne({_id:course._id},{$set:{creditHours:10}});const result=await preview();assert.equal(result.body.eligible,true,JSON.stringify(result.body));assert.equal(result.body.quote.maxAllowed,34);assert.equal(result.body.quote.extraHours,10);
  await Course.updateOne({_id:course._id},{$set:{creditHours:11}});assert.equal((await create()).status,400);
});
test('83 simultaneous additions cannot oversubscribe the actual draft budget',async()=>{
  await Course.updateOne({_id:course._id},{$set:{creditHours:4}});const other=await extra('CONCURRENT702',4);
  const results=await Promise.all([create(),create([other])]);assert.deepEqual(results.map(row=>row.status).sort(),[201,400]);assert.equal(await ExtraHoursRequest.countDocuments(),1);
});

test('60 accompanying Bachelor Project courses retain full-course approval and pricing',async()=>{
  await User.updateOne({_id:student._id},{$set:{completedCourses:completions()}});
  await Schedule.updateOne({_id:schedule._id},{$set:{selectedCourses:[{courseCode:'BACHELOR-PROJECT',courseName:'Bachelor Project',creditHours:0,isBachelorProject:true,bachelorSeason:'Winter'}],totalRegisteredHours:0}});
  const result=await preview();assert.equal(result.body.eligible,true,JSON.stringify(result.body));assert.equal(result.body.quote.bachelorProject,true);assert.equal(result.body.quote.extraHours,6);assert.equal(result.body.quote.totalCost,4800);
});

for(const [registered,expectedTotal] of [[21,27],[22,28],[23,29]])test(`83 request requires a total strictly above standard: ${registered}+6=${expectedTotal}`,async()=>{
  await load(registered);const result=await preview();assert.equal(result.body.quote.projectedTotalHours,expectedTotal);assert.equal(result.body.eligible,expectedTotal>28);
  const submitted=await create();assert.equal(submitted.status,expectedTotal>28?201:400);if(expectedTotal<=28){assert.match(result.body.message,/standard allowance/);assert.equal(await ExtraHoursRequest.countDocuments(),0);}
});
