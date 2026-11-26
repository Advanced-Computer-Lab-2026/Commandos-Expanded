import { test, before, beforeEach, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import app from '../server.js';
import User from '../models/User.js';
import Schedule from '../models/Schedule.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import ActivityLog from '../models/ActivityLog.js';
import SwapRequest from '../models/SwapRequest.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import { createSwapRequest, completeSwapRequest } from '../services/swapRequestService.js';
import Notification from '../models/Notification.js';
import CalendarConnection from '../models/CalendarConnection.js';
import CalendarOAuthState from '../models/CalendarOAuthState.js';
import { calendarEvents, calendarScope, encryptCalendarSecret, decryptCalendarSecret, runCalendarSyncJobs } from '../services/calendarSyncService.js';
import { googleCalendarProvider as provider, CalendarProviderError } from '../services/googleCalendarProvider.js';
import { notifyStudent } from '../services/studentNotificationService.js';
import { recordScheduleLifecycle } from '../services/scheduleLifecycleEvents.js';
import { deriveWorkflow } from '../services/workflowDashboardService.js';
import { runDeadlineReminders } from '../services/notificationJobsService.js';

let database, server, base, student, advising, coordinator, advisor, admin, term, course, offering, schedule, writes, deletes;
const savedEnv = { ...process.env };
const realProvider = { ...provider };
const id = value => String(value._id || value);
const makeUser = (name,role,extra={}) => User.create({fullName:name,role,password:'test-only',email:`${name.toLowerCase()}@${role.includes('Student')?'student.':''}guc.edu.eg`,...extra});
before(async()=>{
  database = await MongoMemoryReplSet.create({replSet:{count:1}}); await mongoose.connect(database.getUri());
  await Promise.all(Object.values(mongoose.models).map(m=>m.init()));
  server = app.listen(0,'127.0.0.1'); await new Promise(resolve=>server.once('listening',resolve)); base=`http://127.0.0.1:${server.address().port}`;
});
beforeEach(async()=>{
  await Promise.all(Object.values(mongoose.connection.collections).map(c=>c.deleteMany({})));
  Object.assign(process.env,{JWT_SECRET:'calendar-workflow-test',GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-secret',
    GOOGLE_REDIRECT_URI:`${base}/api/calendar/google/callback`,CLIENT_URL:base,CALENDAR_TOKEN_KEY:randomBytes(32).toString('base64')});
  [student,advising,coordinator,advisor,admin]=await Promise.all([makeUser('Normal','Normal Student'),makeUser('Advising','Advising Student'),makeUser('Coordinator','Coordinator'),makeUser('Advisor','Advisor'),makeUser('Admin','Administrator')]);
  await User.updateOne({_id:advising._id},{$set:{assignedAdvisor:advisor._id,workflowStatus:'Processed',blockingStep:'None'}});
  const now=Date.now(), day=86400000;
  term=await AcademicTerm.create({name:'Current',academicYear:'2026/2027',season:'Winter',isCurrent:true,termStartDate:new Date(now-day),termEndDate:new Date(now+60*day),
    teachingStartDate:new Date(now),teachingEndDate:new Date(now+59*day),advisingDeadline:new Date(now+30*day),normalStudentSwapDeadline:new Date(now+30*day)});
  course=await Course.create({code:'CSEN101',name:'Calendar Course',faculty:'MET',major:'CS',creditHours:4,totalHours:4,lectureHours:4,courseType:'core',offeringSeason:'Winter'});
  offering=await CourseOffering.create({course:course._id,term:term._id,academicYear:term.academicYear,season:'Winter',isPublished:true,slots:[{
    componentType:'lecture',groupNumber:'1',day:'Sunday',startTime:'08:30',endTime:'10:00',room:'C1',maxCapacity:10,assignedStudentCount:1,remainingCapacity:9,instructor:'Dr Calendar'}]});
  schedule=await Schedule.create({student:student._id,term:term._id,scheduleType:'Standard',status:'Processed',allowedCreditHours:34,
    selectedCourses:[{course:course._id,courseCode:course.code,courseName:course.name,creditHours:4}],assignedSlots:[{course:course._id,courseOffering:offering._id,slotId:offering.slots[0]._id,
      componentType:'lecture',day:'Sunday',startTime:'08:30',endTime:'10:00',room:'C1'}]});
  writes=[];deletes=[];
  mock.method(provider,'exchange',async()=>({access_token:'access-secret',refresh_token:'refresh-secret',expires_in:3600,scope:calendarScope}));
  mock.method(provider,'refresh',async()=>({access_token:'renewed-secret',expires_in:3600}));
  mock.method(provider,'createCalendar',async()=>({id:'managed-calendar'}));
  mock.method(provider,'upsertEvent',async(...args)=>{writes.push(args);return{};});
  mock.method(provider,'deleteEvent',async(...args)=>{deletes.push(args);});
  mock.method(provider,'revoke',async()=>{});
});
afterEach(()=>{mock.restoreAll();Object.assign(provider,realProvider);});
after(async()=>{await new Promise(resolve=>server.close(resolve));await mongoose.disconnect();await database.stop();
  for(const key of ['JWT_SECRET','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REDIRECT_URI','CLIENT_URL','CALENDAR_TOKEN_KEY']){if(savedEnv[key]===undefined)delete process.env[key];else process.env[key]=savedEnv[key];}
});
async function http(actor,path,method='GET',body,cookie){
  const response=await fetch(base+path,{method,redirect:'manual',headers:{...(actor?{Authorization:`Bearer ${jwt.sign({sub:id(actor)},process.env.JWT_SECRET)}`} : {}),
    ...(body?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return{status:response.status,body:await response.json().catch(()=>null),cookie:response.headers.get('set-cookie'),location:response.headers.get('location')};
}
async function connect(actor=student){const start=await http(actor,'/api/calendar/google/connect','POST');assert.equal(start.status,200);
  const url=new URL(start.body.url), cookie=start.cookie.split(';')[0];
  const result=await http(null,`/api/calendar/google/callback?state=${url.searchParams.get('state')}&code=test-code`,'GET',null,cookie);
  assert.equal(result.status,302);return{start,url,cookie,result};}

test('116 OAuth uses offline app-created scope, PKCE, browser binding and one-time state',async()=>{
  const {start,url,cookie,result}=await connect();assert.equal(url.origin,'https://accounts.google.com');assert.equal(url.searchParams.get('scope'),calendarScope);
  assert.equal(url.searchParams.get('access_type'),'offline');assert.equal(url.searchParams.get('code_challenge_method'),'S256');
  assert.match(start.cookie,/HttpOnly/);assert.match(start.cookie,/SameSite=Lax/);assert.equal(result.location,`${base}/student/schedule?connected=1`);
  assert.equal((await http(null,`/api/calendar/google/callback?state=${url.searchParams.get('state')}&code=test-code`,'GET',null,cookie)).status,400);
  const raw=await CalendarConnection.findOne().select('+encryptedTokens').lean();assert.ok(!raw.encryptedTokens.includes('refresh-secret'));
  assert.equal(decryptCalendarSecret(raw.encryptedTokens).refresh_token,'refresh-secret');assert.equal((await CalendarConnection.findOne().lean()).encryptedTokens,undefined);
  const status=await http(student,'/api/calendar');assert.equal(status.body.connected,true);assert.ok(!JSON.stringify(status.body).includes('secret'));
});
test('116 rejects foreign, expired, denied and session-revoked callbacks',async()=>{
  const start=await http(student,'/api/calendar/google/connect','POST'),state=new URL(start.body.url).searchParams.get('state'),cookie=start.cookie.split(';')[0];
  assert.equal((await http(null,`/api/calendar/google/callback?state=${state}&code=x`,'GET',null,'guc_calendar_oauth=wrong')).status,400);
  await CalendarOAuthState.updateMany({},{$set:{expiresAt:new Date(0)}});
  assert.equal((await http(null,`/api/calendar/google/callback?state=${state}&code=x`,'GET',null,cookie)).status,400);
  const next=await http(student,'/api/calendar/google/connect','POST'),nextState=new URL(next.body.url).searchParams.get('state');
  await User.updateOne({_id:student._id},{$inc:{sessionVersion:1}});
  assert.equal((await http(null,`/api/calendar/google/callback?state=${nextState}&code=x`,'GET',null,next.cookie.split(';')[0])).status,401);
  assert.equal(await CalendarConnection.countDocuments(),0);
});
test('116 enforces student ownership and handles missing configuration',async()=>{
  assert.equal((await http(null,'/api/calendar')).status,401);assert.equal((await http(advisor,'/api/calendar')).status,403);
  await connect();assert.equal((await http(advising,'/api/calendar')).body.connected,false);
  delete process.env.GOOGLE_CLIENT_SECRET;assert.equal((await http(student,'/api/calendar')).body.configured,false);
  assert.equal((await http(student,'/api/calendar/google/connect','POST')).status,503);
});
test('116 creates weekly Cairo events with course, room and instructor and automatically reconciles updates/removals',async()=>{
  await connect();const first=new Date();await runCalendarSyncJobs(first);assert.equal(writes.length,1);
  const [,,eventId,event]=writes[0];assert.match(eventId,/^[a-f0-9]{64}$/);assert.match(event.summary,/CSEN101 Calendar Course/);
  assert.equal(event.start.timeZone,'Africa/Cairo');assert.equal(event.location,'C1');assert.match(event.description,/Dr Calendar/);assert.match(event.recurrence[0],/COUNT=\d+/);
  await runCalendarSyncJobs(new Date(first.getTime()+61000));assert.equal(writes.length,1);
  await Schedule.updateOne({_id:schedule._id},{$set:{'assignedSlots.0.room':'C2'}});
  await runCalendarSyncJobs(new Date(first.getTime()+122000));assert.equal(writes.length,2);assert.equal(writes[1][2],eventId);assert.equal(writes[1][3].location,'C2');
  await Schedule.updateOne({_id:schedule._id},{$set:{status:'Draft'}});
  await runCalendarSyncJobs(new Date(first.getTime()+183000));assert.equal(deletes.length,1);assert.equal(deletes[0][2],eventId);
});
test('116 bounds recurrences to teaching dates across DST and never exports drafts',()=>{
  const value=schedule.toObject(), dates={teachingStartDate:'2026-04-20',teachingEndDate:'2026-05-10'};
  const events=calendarEvents(value,dates,[offering.toObject()]);assert.equal(events[0].body.start.dateTime,'2026-04-26T08:30:00');
  assert.equal(events[0].body.recurrence[0],'RRULE:FREQ=WEEKLY;COUNT=3');assert.deepEqual(calendarEvents({...value,status:'Draft'},dates),[]);
  assert.throws(()=>calendarEvents({...value,assignedSlots:[{...value.assignedSlots[0],startTime:'99:00'}]},dates),/Invalid schedule meeting/);
});
test('116 refreshes expired tokens, retries transient failures and reports revoked consent',async()=>{
  await connect();const c=await CalendarConnection.findOne().select('+encryptedTokens');
  await CalendarConnection.updateOne({_id:c._id},{$set:{encryptedTokens:encryptCalendarSecret({access_token:'old',refresh_token:'refresh-secret',expiresAt:1})}});
  mock.method(provider,'upsertEvent',async()=>{throw new CalendarProviderError(503);});
  const first=new Date();await runCalendarSyncJobs(first);let result=await CalendarConnection.findById(c._id);assert.equal(result.status,'Retrying');
  assert.equal(result.attempts,1);assert.ok(result.nextAttemptAt>first);
  mock.method(provider,'upsertEvent',async()=>{throw new CalendarProviderError(401,true);});
  await runCalendarSyncJobs(new Date(first.getTime()+61000));result=await CalendarConnection.findById(c._id);assert.equal(result.status,'Reconnect Required');
});
test('116 disconnect erases credentials and OAuth status is isolated to its student',async()=>{
  await connect();assert.equal((await http(advising,'/api/calendar','DELETE')).status,200);assert.equal(await CalendarConnection.countDocuments(),1);
  assert.equal((await http(student,'/api/calendar','DELETE')).status,200);assert.equal(await CalendarConnection.countDocuments(),0);
});
test('116 rejects denied or incomplete provider consent without connecting',async()=>{
  let start=await http(student,'/api/calendar/google/connect','POST');
  assert.equal((await http(null,`/api/calendar/google/callback?state=${new URL(start.body.url).searchParams.get('state')}&error=access_denied`,'GET',null,start.cookie.split(';')[0])).status,400);
  start=await http(student,'/api/calendar/google/connect','POST');mock.method(provider,'exchange',async()=>({access_token:'x',scope:calendarScope}));
  assert.equal((await http(null,`/api/calendar/google/callback?state=${new URL(start.body.url).searchParams.get('state')}&code=x`,'GET',null,start.cookie.split(';')[0])).status,400);
  assert.equal(await CalendarConnection.countDocuments(),0);
});
test('116 provider adapter recovers PUT-not-found and insert conflicts with the same stable event id',async()=>{
  mock.restoreAll();Object.assign(provider,realProvider);const calls=[],statuses=[404,409,200];
  mock.method(globalThis,'fetch',async(url,options)=>{calls.push({url,options});return new Response('{}',{status:statuses.shift()});});
  await provider.upsertEvent('access','calendar@example.com','abc123',{summary:'Managed event'});
  assert.deepEqual(calls.map(c=>c.options.method),['PUT','POST','PUT']);
  assert.ok(calls.every(c=>c.url.startsWith('https://www.googleapis.com/calendar/v3/calendars/calendar%40example.com/events')));
  assert.equal(JSON.parse(calls[1].options.body).id,'abc123');
});
test('117 swap open and completion notifications are atomic, owner-scoped and shown in workflow dashboard',async()=>{
  await User.updateOne({_id:student._id},{$set:{major:'CS',currentSemester:5}});
  await Schedule.updateOne({_id:schedule._id},{$set:{studyGroup:'1','assignedSlots.0.groupNumber':'1'}});
  const partner=await makeUser('Partner','Normal Student',{major:'CS',currentSemester:5});
  offering.eligibleMajorGroups=[{major:'CS',semester:5}];offering.slots[0].major='CS';
  offering.slots.push({componentType:'lecture',major:'CS',groupNumber:'2',day:'Monday',startTime:'08:30',endTime:'10:00',room:'C2',instructor:'Dr Calendar',maxCapacity:10,assignedStudentCount:1,remainingCapacity:9});
  await offering.save();const slot=offering.slots[1].toObject();
  const assigned={course:course._id,courseOffering:offering._id,slotId:slot._id,componentType:'lecture',major:'CS',groupNumber:'2',day:slot.day,startTime:slot.startTime,endTime:slot.endTime,room:slot.room};
  await ScheduleTemplate.create({term:term._id,major:'CS',semester:5,studyGroup:'2',courseIds:[course._id],courseCodes:[course.code],slots:[assigned],isPublished:true});
  const partnerSchedule=await Schedule.create({student:partner._id,term:term._id,scheduleType:'Standard',status:'Processed',allowedCreditHours:34,studyGroup:'2',selectedCourses:schedule.selectedCourses,assignedSlots:[assigned]});
  const path='/api/eligible-swaps/requests';
  assert.equal((await http(advising,path,'POST',{desiredGroups:['2']})).status,403);
  assert.equal((await http(student,path,'POST',{desiredGroups:['1']})).status,400);
  const first=await http(student,path,'POST',{desiredGroups:['2']});
  assert.equal(first.status,201,JSON.stringify(first.body));
  assert.equal((await http(student,path,'POST',{desiredGroups:['2']})).status,409);
  const incoming=await http(partner,path+'/eligible');
  assert.equal(incoming.status,200);
  assert.deepEqual(incoming.body.items.map(item=>item.requesterGroup),['1']);
  assert.equal(incoming.body.items[0].schedule.assignedSlots.length,1);
  assert.ok(!JSON.stringify(incoming.body).includes(id(student)));
  assert.equal((await http(partner,path+'/'+first.body.id+'/withdraw','POST')).status,409);
  assert.equal((await http(student,path+'/'+first.body.id+'/withdraw','POST')).status,200);
  assert.equal((await http(student,path+'/mine')).body.items[0].status,'Withdrawn');
  assert.equal((await http(partner,path+'/eligible')).body.items.length,0);
  await Notification.deleteMany({});
  mock.method(Notification,'updateOne',async()=>{throw new Error('Injected write failure');});
  await assert.rejects(createSwapRequest(student._id,{desiredGroups:['2']}),/Injected write failure/);assert.equal(await SwapRequest.countDocuments(),1);
  mock.restoreAll();const request=await createSwapRequest(student._id,{desiredGroups:['2']});assert.equal(await Notification.countDocuments({recipientId:student._id}),1);
  const savedAlternative = await SwapRequest.create({ requesterStudent: student._id, term: term._id, requesterGroup: '1',
    requesterSchedule: schedule._id, requesterCourseCodes: [course.code], desiredGroups: ['2'], status: 'Saved' });
  const priorPartnerRequest=await SwapRequest.create({requesterStudent:partner._id,term:term._id,requesterGroup:'2',
    requesterSchedule:partnerSchedule._id,requesterCourseCodes:[course.code],desiredGroups:['1']});
  mock.method(Notification,'updateOne',async()=>{throw new Error('Injected write failure');});
  await assert.rejects(completeSwapRequest(partner._id,request.id),/Injected write failure/);
  assert.equal((await Schedule.findById(schedule._id)).studyGroup,'1');assert.equal((await SwapRequest.findById(request.id)).status,'Open');
  assert.equal((await SwapRequest.findById(priorPartnerRequest._id)).status,'Open');
  assert.equal((await SwapRequest.findById(savedAlternative.id)).status, 'Saved');
  mock.restoreAll();await completeSwapRequest(partner._id,request.id);assert.equal(await Notification.countDocuments({category:'Schedule Swap'}),3);
  assert.equal((await SwapRequest.findById(priorPartnerRequest._id)).status,'Withdrawn');
  assert.equal((await SwapRequest.findById(savedAlternative.id)).status, 'Withdrawn');
  assert.equal((await http(partner,path+'/'+request.id+'/complete','POST')).status,409);
  for (const [actor,from,to] of [[student,'1','2'],[partner,'2','1']]) {
    const history=(await http(actor,path+'/mine')).body.items.find(item=>item.id===request.id);
    assert.deepEqual([history.status,history.myGroup,history.otherGroup],['Completed',from,to]);
    const saved=await Schedule.findOne({student:actor._id,term:term._id});
    assert.equal(saved.studyGroup,to);
    assert.equal(String(saved.assignedSlots[0].slotId),String(offering.slots[Number(to)-1]._id));
    assert.equal(saved.selectedCourses[0].courseCode,course.code);
  }
  const dashboard=await http(coordinator,'/api/workflow-dashboard?requestType=Group%20Swap');assert.equal(dashboard.body.total,2);assert.ok(dashboard.body.items.every(s=>s.workflowStatus==='Swap Completed'));
  const expiring=await http(partner,path,'POST',{desiredGroups:['2']});
  assert.equal(expiring.status,201,JSON.stringify(expiring.body));
  await AcademicTerm.updateOne({_id:term._id},{$set:{normalStudentSwapDeadline:new Date(Date.now()-1000)}});
  assert.equal((await http(student,path+'/eligible')).body.items.length,0);
  assert.equal((await http(partner,path+'/mine')).body.items.find(item=>item.id===expiring.body.id).status,'Expired');
  assert.equal((await http(partner,path+'/'+expiring.body.id+'/withdraw','POST')).status,409);
});
test('a normal student can submit one active schedule swap for multiple groups and replace it after withdrawal', async () => {
  await User.updateOne({ _id: student._id }, { $set: { major: 'CS', currentSemester: 5 } });
  await Schedule.updateOne({ _id: schedule._id }, { $set: { studyGroup: '1', 'assignedSlots.0.groupNumber': '1' } });
  const partner = await makeUser('Partner', 'Normal Student', { major: 'CS', currentSemester: 5 });
  offering.eligibleMajorGroups = [{ major: 'CS', semester: 5 }];
  for (const groupNumber of ['2', '3']) {
    offering.slots.push({ componentType: 'lecture', major: 'CS', groupNumber, day: 'Monday',
      startTime: '08:30', endTime: '10:00', room: 'C2', maxCapacity: 10, remainingCapacity: 10 });
  }
  await offering.save();
  for (const slot of offering.slots.slice(1)) {
    const assigned = { ...slot.toObject(), course: course._id, courseOffering: offering._id, slotId: slot._id };
    await ScheduleTemplate.create({ term: term._id, major: 'CS', semester: 5, studyGroup: slot.groupNumber,
      courseIds: [course._id], courseCodes: [course.code], slots: [assigned], isPublished: true });
    if (slot.groupNumber === '2') {
      await Schedule.create({ student: partner._id, term: term._id, scheduleType: 'Standard', status: 'Processed',
        allowedCreditHours: 34, studyGroup: '2', selectedCourses: schedule.selectedCourses, assignedSlots: [assigned] });
    }
  }

  const path = '/api/eligible-swaps/requests';
  const submit = groups => http(student, path, 'POST', { desiredGroups: groups });
  const matches = async () => (await http(partner, path + '/eligible')).body.items.map(item => item.id);
  const legacy = await SwapRequest.create({ requesterStudent: student._id, term: term._id, requesterGroup: '1',
    requesterSchedule: schedule._id, requesterCourseCodes: [course.code], desiredGroups: ['2'], status: 'Saved' });
  assert.deepEqual(await matches(), []);
  assert.equal((await http(student, path, 'POST', { desiredGroups: ['2'], activate: false })).status, 400);

  const results = await Promise.all([submit(['2', '3']), submit(['2', '3'])]);
  assert.deepEqual(results.map(response => response.status).sort(), [201, 409], JSON.stringify(results));
  const active = results.find(response => response.status === 201).body;
  assert.equal(active.status, 'Open');
  assert.deepEqual(active.desiredGroups, ['2', '3']);
  assert.deepEqual(await matches(), [active.id]);
  assert.equal((await submit(['3'])).status, 409);
  assert.equal((await http(student, `${path}/${legacy.id}/activate`, 'POST')).status, 404);
  assert.equal((await http(student, `${path}/${active.id}/deactivate`, 'POST')).status, 404);
  assert.equal((await http(student, `${path}/${legacy.id}/withdraw`, 'POST')).body.status, 'Withdrawn');
  assert.deepEqual(await matches(), [active.id]);

  assert.equal((await http(student, `${path}/${active.id}/withdraw`, 'POST')).body.status, 'Withdrawn');
  assert.deepEqual(await matches(), []);
  const replacement = await submit(['3']);
  assert.equal(replacement.status, 201, JSON.stringify(replacement.body));
  assert.equal(replacement.body.status, 'Open');
  assert.equal(await SwapRequest.countDocuments({ requesterStudent: student._id, status: 'Open' }), 1);
  const history = (await http(student, path + '/mine')).body.items;
  assert.equal(history.find(item => item.id === active.id).status, 'Withdrawn');
  assert.equal(history.find(item => item.id === replacement.body.id).status, 'Open');
});

test('117 recipient event contracts enforce student type, active account and deduplication',async()=>{
  for(const event of ['reviewReady','slotDecision','extraHours','payment','deferred','refund','graduationPlan','exitExam']) {
    await User.db.transaction(async session=>{for(const recipient of [student,advising])await notifyStudent({studentId:recipient._id,event,sourceId:course._id,message:'Your own request changed.',session});});
  }
  assert.equal(await Notification.countDocuments({recipientId:student._id}),0);assert.equal(await Notification.countDocuments({recipientId:advising._id}),8);
  await notifyStudent({studentId:advising._id,event:'slotDecision',sourceId:course._id,message:'Repeated'});assert.equal(await Notification.countDocuments(),8);
});
test('122 dashboard derives status from records rather than editable User status, supports all groupings and role gates',async()=>{
  let response=await http(coordinator,'/api/workflow-dashboard');assert.equal(response.status,200);assert.equal(response.body.total,2);
  assert.equal(response.body.items.find(s=>s.id===id(advising)).workflowStatus,'Not Started');
  assert.equal((await http(advisor,'/api/workflow-dashboard')).status,403);assert.equal((await http(admin,'/api/workflow-dashboard')).status,403);
  assert.equal((await http(student,'/api/workflow-dashboard')).status,403);
  await Schedule.create({student:advising._id,term:term._id,scheduleType:'Advising',status:'Ready for Student Review',allowedCreditHours:34});
  await SlotChangeRequest.create({student:advising._id,advisor:advisor._id,term:term._id,schedule:schedule._id,course:course._id,componentType:'lecture',status:'Pending'});
  response=await http(coordinator,'/api/workflow-dashboard?groupBy=advisor&requestType=Slot%20Change');assert.equal(response.body.total,1);assert.equal(response.body.items[0].workflowStatus,'Change Request Pending');
  assert.equal(response.body.groups[0].label,'Advisor');assert.equal(response.body.items[0].requests[0].awaitingAction,true);
  assert.equal((await http(coordinator,'/api/workflow-dashboard?groupBy=requestType')).status,200);
  assert.equal((await http(coordinator,'/api/workflow-dashboard?groupBy=invalid')).status,400);
});
test('122 approval and settlement blockers derive from request states',()=>{
  const s={role:'Advising Student',workflowStatus:'Processed'},draft={status:'Ready for Student Review'};
  assert.equal(deriveWorkflow(s,draft,[{type:'Extra Hours',status:'Pending'}]).status,'Pending Approval');
  assert.equal(deriveWorkflow(s,draft,[{type:'Extra Hours',status:'Approved',settlementStatus:'Awaiting Payment Choice'}]).status,'Awaiting Payment Choice');
  assert.equal(deriveWorkflow(s,draft,[{type:'Extra Hours',status:'Approved',settlementStatus:'Failed'}]).blockingStep,'Awaiting Payment Completion');
  assert.equal(deriveWorkflow(s,draft,[{type:'Extra Hours',status:'Approved',settlementStatus:'Deferred to Next Installment',isHoursActivated:true}]).status,'Deferred to Next Installment');
  assert.equal(deriveWorkflow(s,draft,[{type:'Extra Hours',status:'Approved',settlementStatus:'Paid',isHoursActivated:true}]).status,'Ready to Process');
});

test('122 closed settlements do not block processing; inconsistent activation still does', () => {
  const actor = { role: 'Advising Student' }, ready = { status: 'Ready for Student Review' };
  for (const settlementStatus of ['Cancelled', 'Refunded']) {
    const closed = { type: 'Extra Hours', status: 'Approved', settlementStatus, isHoursActivated: false };
    assert.equal(deriveWorkflow(actor, ready, [closed]).status, 'Ready to Process');
    assert.equal(deriveWorkflow(actor, ready, [{ ...closed, isHoursActivated: true }]).blockingStep, 'Schedule Validation Issue');
  }
  assert.equal(deriveWorkflow(actor, { status: 'Draft', reopeningReason: 'Correct allocation' }).status, 'Reopened');
  assert.equal(deriveWorkflow(actor, { status: 'Draft' }).status, 'Draft');
});

async function advisingDraft() {
  await User.updateOne({ _id: advising._id }, { $set: { major: 'CS', currentSemester: 5, gpa: 2, studentId: '64-12345' } });
  offering.eligibleMajorGroups = [{ major: 'CS', semester: 5 }];
  offering.slots[0].major = 'CS';
  await offering.save();
  const copy = schedule.toObject();
  delete copy._id; delete copy.__v;
  return Schedule.create({ ...copy, student: advising._id, scheduleType: 'Advising', status: 'Draft',
    version: 1, allowedCreditHours: 30, totalRegisteredHours: 4, remainingCreditHours: 26,
    assignedSlots: [{ ...copy.assignedSlots[0], major: 'CS', groupNumber: '1', capacityReserved: true }] });
}
const readyPath = () => `/api/schedule-validation/students/${id(advising)}/draft/ready-for-review`;
const lifecyclePath = () => `/api/schedule-lifecycle/students/${id(advising)}/draft`;

test('74 and 79: save an incomplete draft, reload it, and block review and processing until valid', async () => {
  const draft = await advisingDraft();
  await Schedule.updateOne({ _id: draft._id }, { $set: { assignedSlots: [] } });
  const saved = await http(advisor, lifecyclePath(), 'PUT', { expectedVersion: 1 });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const reloaded = await http(advisor, lifecyclePath());
  assert.equal(reloaded.status, 200);
  assert.equal(reloaded.body.schedule.version, 2);
  assert.equal(reloaded.body.schedule.selectedCourses.length, 1);
  assert.deepEqual(reloaded.body.schedule.assignedSlots, []);
  const validation = await http(advisor, readyPath().replace('/ready-for-review', '/validate'), 'POST', { expectedVersion: 2 });
  assert.equal(validation.status, 200);
  assert.ok(validation.body.issues.some(issue => issue.code === 'MISSING_REQUIRED_SLOT'));
  assert.equal((await http(advisor, readyPath(), 'POST', { expectedVersion: 2 })).status, 409);
  assert.equal((await http(coordinator, lifecyclePath(), 'PUT', { action: 'process', expectedVersion: 2 })).status, 409);
  assert.equal((await Schedule.findById(draft._id)).status, 'Draft');
});

test('81 blocks processing until the slot change, approval, and settlement are resolved', async () => {
  const draft = await advisingDraft();
  assert.equal((await http(advisor, readyPath(), 'POST', { expectedVersion: 1 })).status, 200);
  const slot = await SlotChangeRequest.create({ student: advising._id, term: term._id, schedule: draft._id,
    course: course._id, componentType: 'lecture' });
  const extra = await ExtraHoursRequest.create({ student: advising._id, advisor: advisor._id, term: term._id,
    totalRequestedHours: 1, totalCost: 800, coordinatorDecision: 'Pending' });
  const process = () => http(coordinator, lifecyclePath(), 'PUT', { action: 'process', expectedVersion: 2 });
  assert.equal((await process()).status, 409);
  await SlotChangeRequest.updateOne({ _id: slot._id }, { $set: { status: 'Withdrawn' } });
  assert.equal((await process()).status, 409);
  await ExtraHoursRequest.updateOne({ _id: extra._id }, { $set: { coordinatorDecision: 'Approved', settlementStatus: 'Awaiting Payment Choice' } });
  assert.equal((await process()).status, 409);
  assert.equal((await Schedule.findById(draft._id)).status, 'Ready for Student Review');
  await ExtraHoursRequest.updateOne({ _id: extra._id }, { $set: { settlementStatus: 'Cancelled' } });
  assert.equal((await process()).status, 200);
});

test('80–82 drive 116/117/121/122/123 through actual endpoints, including reprocessing', async () => {
  const draft = await advisingDraft();
  const now = new Date();
  await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: new Date(+now + 6 * 86400000) } });
  await connect(advising);
  await runCalendarSyncJobs(now);
  assert.equal(writes.length, 0);
  await runDeadlineReminders(now);
  assert.equal(await Notification.countDocuments({ category: 'Deadline Reminder' }), 2);

  const ready = await http(advisor, readyPath(), 'POST', { expectedVersion: 1 });
  assert.equal(ready.status, 200, JSON.stringify(ready.body));
  assert.equal(ready.body.version, 2);
  assert.equal((await http(advising, '/api/student-schedule-view/registered-courses')).status, 200);
  assert.equal((await http(advisor, readyPath(), 'POST', { expectedVersion: 1 })).status, 409);
  const processed = await http(coordinator, lifecyclePath(), 'PUT', { action: 'process', expectedVersion: 2 });
  assert.equal(processed.status, 200, JSON.stringify(processed.body));
  await runCalendarSyncJobs(new Date(+now + 61000));
  assert.equal(writes.length, 1);
  const eventId = writes[0][2];
  await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: new Date(+now + 86400000) } });
  await runDeadlineReminders(now);
  assert.equal(await Notification.countDocuments({ category: 'Deadline Reminder' }), 2, 'Processed schedules receive no reminders');

  const reopened = await http(advisor, lifecyclePath(), 'PUT', { action: 'reopen', expectedVersion: 3, reason: 'Correct allocation' });
  assert.equal(reopened.status, 200, JSON.stringify(reopened.body));
  assert.equal(reopened.body.status, 'Draft');
  assert.equal((await http(advising, '/api/student-schedule-view/registered-courses')).status, 403);
  assert.equal((await http(advising, `/api/student-schedule-view/view/${id(advising)}`)).status, 403);
  assert.equal((await http(advising, '/api/student-schedule-view/export/pdf')).status, 409);
  await runCalendarSyncJobs(new Date(+now + 122000));
  assert.equal(deletes.length, 1);
  assert.equal(deletes[0][2], eventId);
  const dashboard = await http(coordinator, '/api/workflow-dashboard');
  assert.equal(dashboard.body.items.find(s => s.id === id(advising)).workflowStatus, 'Reopened');
  await runDeadlineReminders(now);
  assert.equal(await Notification.countDocuments({ category: 'Deadline Reminder' }), 4);

  assert.equal((await http(advisor, readyPath(), 'POST', { expectedVersion: 4 })).status, 200);
  assert.equal((await http(advising, '/api/student-schedule-view/registered-courses')).status, 200);
  assert.equal((await http(coordinator, lifecyclePath(), 'PUT', { action: 'process', expectedVersion: 5 })).status, 200);
  await runCalendarSyncJobs(new Date(+now + 183000));
  assert.equal(writes.length, 2);
  assert.equal(writes[1][2], eventId);
  assert.equal((await http(coordinator, lifecyclePath(), 'PUT', { action: 'process', expectedVersion: 5 })).status, 409);

  const history = await http(coordinator, `/api/schedule-audit?historyType=processing&studentId=${id(advising)}`);
  assert.equal(history.body.total, 3);
  assert.deepEqual(history.body.items.map(item => item.scheduleVersion), [6, 4, 3]);
  const reopening = history.body.items.find(item => item.action === 'Schedule Reopened');
  assert.equal(reopening.reopeningReason, 'Correct allocation');
  assert.equal(reopening.user.email, advisor.email);
  assert.equal((await http(admin, '/api/schedule-audit?historyType=processing')).body.total, 3);
  assert.equal(await Notification.countDocuments({ recipientId: advising._id }), 5);
  assert.equal((await Schedule.findById(draft._id)).version, 6);
  assert.equal((await CourseOffering.findById(offering._id)).slots[0].remainingCapacity, 9);
});

for (const transition of ['ready', 'process', 'reopen']) {
  test(`lifecycle ${transition}: notification failure rolls back schedule, workflow and history`, async () => {
    const draft = await advisingDraft();
    if (transition !== 'ready') assert.equal((await http(advisor, readyPath(), 'POST', { expectedVersion: 1 })).status, 200);
    if (transition === 'reopen') assert.equal((await http(coordinator, lifecyclePath(), 'PUT', { action: 'process', expectedVersion: 2 })).status, 200);
    const before = await Schedule.findById(draft._id).lean();
    const studentBefore = await User.findById(advising._id).lean();
    const counts = [await Notification.countDocuments(), await ActivityLog.countDocuments()];
    mock.method(Notification, 'updateOne', async () => { throw new Error('Injected notification failure'); });
    const response = transition === 'ready'
      ? await http(advisor, readyPath(), 'POST', { expectedVersion: before.version })
      : await http(coordinator, lifecyclePath(), 'PUT', { action: transition, expectedVersion: before.version, ...(transition === 'reopen' ? { reason: 'Correct allocation' } : {}) });
    assert.equal(response.status, 500);
    assert.deepEqual(await Schedule.findById(draft._id).lean(), before);
    assert.deepEqual(await User.findById(advising._id).lean(), studentBefore);
    assert.deepEqual([await Notification.countDocuments(), await ActivityLog.countDocuments()], counts);
  });
}
test('123 lifecycle contract atomically records staff snapshots, version and reason, with student notification',async()=>{
  const advisingSchedule=await Schedule.create({student:advising._id,term:term._id,scheduleType:'Advising',status:'Draft',allowedCreditHours:34,version:3});
  await User.db.transaction(async session=>{await recordScheduleLifecycle({schedule:advisingSchedule,student:advising,actor:advisor,action:'Schedule Reopened',reason:'Correct the room allocation',session});});
  const result=await http(coordinator,`/api/schedule-audit?historyType=processing&studentId=${id(advising)}`);
  assert.equal(result.body.total,1);const item=result.body.items[0];assert.equal(item.scheduleVersion,3);assert.equal(item.reopeningReason,'Correct the room allocation');assert.equal(item.user.email,advisor.email);
  assert.equal((await http(admin,'/api/schedule-audit?historyType=processing')).body.total,1);
  assert.equal((await http(coordinator,`/api/schedule-audit?historyType=processing&studentId=${id(student)}`)).status,404);
  assert.equal((await http(advisor,'/api/schedule-audit?historyType=processing')).status,403);
  assert.equal(await Notification.countDocuments({recipientId:advising._id,category:'Schedule Reopened'}),1);
  await assert.rejects(User.db.transaction(async session=>{await recordScheduleLifecycle({schedule:advisingSchedule,student:advising,actor:advisor,action:'Schedule Reopened',reason:'Rollback',session});throw new Error('Abort');}),/Abort/);
  assert.equal(await ActivityLog.countDocuments(),1);
});
