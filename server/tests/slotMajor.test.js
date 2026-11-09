import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import * as server from '../utils/slotMajor.js';
import * as client from '../../client/src/utils/slotMajor.js';
import { offeringSlotConflictError } from '../utils/offeringConflicts.js';
import { offeringSlotConflictError as clientConflict } from '../../client/src/utils/offeringConflicts.js';
import { offeringPeriodTimes } from '../../client/src/utils/offeringPeriods.js';
import { exclusiveGroupConflict } from '../utils/templateGroupReservations.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import AcademicTerm from '../models/AcademicTerm.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import User from '../models/User.js';
import Schedule from '../models/Schedule.js';
import { createCourseOffering, updateCourseOffering } from '../controllers/courseOfferingController.js';
import { createTemplate, listOfferings, assignStudentGroup } from '../services/scheduleTemplateService.js';

const groups = major => [{major,semester:1}];
const meeting = (major, componentType='tutorial', patch={}) => ({major,componentType,groupNumber:'1',tutorialNumber:componentType==='lecture'?undefined:'10',day:'Sunday',startTime:'08:00',endTime:'09:00',room:major+' '+componentType,instructor:major+' '+componentType,maxCapacity:20,assignedStudentCount:0,...patch});
for (const [name, helpers] of [['server',server],['client',client]]) {
 test(name+' permits only majors eligible for the offering', () => {
  assert.deepEqual(helpers.eligibleSlotMajors(groups('MET/CS')),['CS']);
  assert.deepEqual(helpers.eligibleSlotMajors(groups('DMET')),['DMET']);
  assert.deepEqual(helpers.eligibleSlotMajors(groups('Both')),['CS','DMET','Both']);
  for(const eligible of ['CS','DMET','Both']) for(const selected of ['CS','DMET','Both','invalid',undefined]) {
   const valid = eligible==='Both'?['CS','DMET','Both'].includes(selected):selected===eligible;
   assert.equal(helpers.slotMajorError({major:selected},groups(eligible))==='',valid);
  }
  assert.equal(helpers.normalizeSlotMajor('MET'),'CS');
  assert.equal(helpers.slotAllowsMajor({major:'invalid'},'CS'),false);
  assert.equal(helpers.effectiveSlotMajor({},groups('CS')),'CS');
 });
}
for (const [name, conflict] of [['server',offeringSlotConflictError],['client',clientConflict]]) {
 for(const left of ['lecture','tutorial','lab']) for(const right of ['lecture','tutorial','lab']) {
  test(name+' allows disjoint-major '+left+'/'+right+' overlaps with identical labels',()=>{
   assert.equal(conflict([meeting('CS',left),meeting('DMET',right)],[],groups('Both')),null);
   assert.ok(conflict([meeting('Both',left),meeting('DMET',right)],[],groups('Both')));
  });
 }
 test(name+' keeps resource conflicts and tutorial ownership scoped to major',()=>{
  assert.match(conflict([meeting('CS'),meeting('DMET','lab',{room:'CS tutorial'})]),/room/);
  assert.match(conflict([meeting('CS'),meeting('DMET','lab',{instructor:'CS tutorial'})]),/instructor/);
  assert.equal(conflict([meeting('CS'),meeting('DMET','lab',{groupNumber:'2',day:'Monday'})]),null);
  assert.match(conflict([meeting('CS'),meeting('Both','lab',{groupNumber:'2',day:'Monday'})]),/already belongs/);
  const external={...meeting('CS','lecture'),eligibleMajorGroups:groups('CS')};
  assert.equal(conflict([meeting('DMET','lecture')],[external],groups('Both')),null);
  assert.ok(conflict([meeting('Both','lecture')],[external],groups('Both')));
 });
}
test('tutorial reservations allow disjoint-major labels but protect shared slots',()=>{
 const a={...meeting('CS'),courseOffering:'offering'}, b={...meeting('DMET'),courseOffering:'offering'};
 assert.equal(exclusiveGroupConflict([a],[{slots:[b]}]),null);
 assert.ok(exclusiveGroupConflict([{...a,major:'Both'}],[{slots:[b]}]));
});
test('create/update persist major and template options enforce it', {timeout:30000},async()=>{
 const db=await MongoMemoryReplSet.create({replSet:{count:1}});
 try{
  await mongoose.connect(db.getUri());
  await Promise.all([Course.init(),CourseOffering.init(),AcademicTerm.init(),ScheduleTemplate.init(), User.init(), Schedule.init()]);
  const term=await AcademicTerm.create({name:'Major term',academicYear:'2026/2027',season:'Winter',termStartDate:new Date(),termEndDate:new Date(),teachingStartDate:new Date(),teachingEndDate:new Date(),advisingDeadline:new Date(),normalStudentSwapDeadline:new Date()});
  const course=await Course.create({code:'COMMON1',name:'Common',creditHours:6,totalHours:6,lectureHours:2,tutorialHours:2,labHours:2,major:'Both',recommendedSemester:1,courseType:'core',offeringSeason:'Winter'});
  const run=async(handler,body,id)=>{const res={statusCode:200,status(code){this.statusCode=code;return this;},json(data){this.data=data;return this;}};await handler({body,params:{id}},res);return res;};
  const slots=['CS','DMET'].flatMap(major=>['lecture','tutorial','lab'].map((type,i)=>meeting(major,type,{startTime:['08:00','09:00','10:00'][i],endTime:['09:00','10:00','11:00'][i]})));
  const created=await run(createCourseOffering,{course:course.id,term:term.id,eligibleMajorGroups:groups('Both'),slots,isPublished:true});
  assert.equal(created.statusCode,201,JSON.stringify(created.data));
  const offering=created.data;
  assert.deepEqual(offering.slots.map(slot=>slot.major),['CS','CS','CS','DMET','DMET','DMET']);
  const actor=await User.create({fullName:'Coordinator',email:'major-coordinator@guc.edu.eg',password:'test-password',role:'Coordinator'});
  for(const major of ['CS','DMET']) {
   const options=await listOfferings({term:term.id,major,semester:1,studyGroup:'1'});
   assert.equal(options.items[0].slots.length,3);
   assert.ok(options.items[0].slots.every(slot=>slot.major===major));
   const refs=offering.slots.filter(slot=>slot.major===major).map(slot=>({courseOffering:offering.id,slotId:String(slot._id)}));
   const template=await createTemplate({term:term.id,major,semester:1,studyGroup:'1',courseIds:[course.id],slots:refs,isPublished:true});
   const student=await User.create({fullName:major+' Student',email:major.toLowerCase()+'-major@student.guc.edu.eg',password:'test-password',role:'Normal Student',major,currentSemester:1});
   await assignStudentGroup(String(template._id),student.id,{updatedAt:template.updatedAt.toISOString(),expectedGroup:null,expectedVersion:0,tutorialNumber:'10'},actor);
   const schedule=await Schedule.findOne({student:student._id});
   assert.equal(schedule.assignedSlots.length,3);
   assert.ok(schedule.assignedSlots.every(slot=>slot.major===major));
  }
  assert.equal(await ScheduleTemplate.countDocuments(),2);
  assert.ok((await CourseOffering.findById(offering.id)).slots.every(slot=>slot.assignedStudentCount===1));
  const incompatible=await run(updateCourseOffering,{slots:offering.slots.map((slot,i)=>({...slot.toObject(),major:i===0?'DMET':slot.major,day:i===0?'Monday':slot.day}))},offering.id);
  assert.equal(incompatible.statusCode,409,JSON.stringify(incompatible.data));
  assert.equal((await CourseOffering.findById(offering.id)).slots[0].major,'CS');
  const missing=await run(updateCourseOffering,{slots:[...offering.slots.map(slot=>slot.toObject()),meeting(undefined,'lecture',{day:'Tuesday'})]},offering.id);
  assert.equal(missing.statusCode,400);
  const sharedEdit=await run(updateCourseOffering,{slots:offering.slots.map((slot,i)=>({...slot.toObject(),major:i===0?'Both':slot.major,day:i===0?'Monday':slot.day}))},offering.id);
  assert.equal(sharedEdit.statusCode,200,JSON.stringify(sharedEdit.data));
  assert.equal((await Schedule.findOne({'assignedSlots.slotId':offering.slots[0]._id})).assignedSlots[0].major,'Both');
  const onlyMet=await Course.create({code:'ONLYMET',name:'MET',creditHours:2,totalHours:2,lectureHours:2,major:'CS',recommendedSemester:1,courseType:'core',offeringSeason:'Winter'});
  for(const major of ['DMET','Both',undefined,'unknown']){
   const rejected=await run(createCourseOffering,{course:onlyMet.id,term:term.id,eligibleMajorGroups:groups('CS'),slots:[meeting(major,'lecture',{day:'Wednesday'})]});
   assert.equal(rejected.statusCode,400,JSON.stringify(rejected.data));
  }
  const valid=await run(createCourseOffering,{course:onlyMet.id,term:term.id,eligibleMajorGroups:groups('CS'),slots:[meeting('MET','lecture',{day:'Wednesday'})]});
  assert.equal(valid.statusCode,201,JSON.stringify(valid.data));
  assert.equal(valid.data.slots[0].major,'CS');
  const invalidEdit=await run(updateCourseOffering,{slots:valid.data.slots.map(slot=>({...slot.toObject(),major:'Both'}))},valid.data.id);
  assert.equal(invalidEdit.statusCode,400);
  const editableCourse=await Course.create({code:'EDITMAJORS',name:'Editable majors',creditHours:6,totalHours:6,lectureHours:2,tutorialHours:2,labHours:2,major:'Both',recommendedSemester:1,courseType:'core',offeringSeason:'Winter'});
  const editable=await run(createCourseOffering,{course:editableCourse.id,term:term.id,eligibleMajorGroups:groups('Both'),slots:['lecture','tutorial','lab'].map((type,index)=>meeting('CS',type,{day:'Friday',room:'Edit '+type,instructor:'Edit '+type,...offeringPeriodTimes(['08:15','10:00','11:45'][index])}))});
  assert.equal(editable.statusCode,201,JSON.stringify(editable.data));
  let editedSlots=editable.data.slots.map(slot=>slot.toObject());
  for(const major of ['DMET','Both','CS']) {
   const edited=await run(updateCourseOffering,{slots:editedSlots.map(slot=>({...slot,major}))},editable.data.id);
   assert.equal(edited.statusCode,200,JSON.stringify(edited.data));
   editedSlots=edited.data.slots.map(slot=>slot.toObject());
   assert.ok(editedSlots.every(slot=>slot.major===major && slot.assignedStudentCount===0 && slot.remainingCapacity===20));
  }
  const clashingTimes=await run(updateCourseOffering,{slots:editedSlots.map((slot,index)=>index===0?{...slot,...offeringPeriodTimes('10:00')}:slot)},editable.data.id);
  assert.equal(clashingTimes.statusCode,400,JSON.stringify(clashingTimes.data));
  assert.equal((await CourseOffering.findById(editable.data.id)).slots[0].startTime,'08:15');
  const rescheduled=await run(updateCourseOffering,{slots:editedSlots.map((slot,index)=>index===0?{...slot,...offeringPeriodTimes('15:45')}:slot)},editable.data.id);
  assert.equal(rescheduled.statusCode,200,JSON.stringify(rescheduled.data));
  assert.equal(rescheduled.data.slots[0].startTime,'15:45');
  assert.equal(rescheduled.data.slots[0].endTime,'17:15');
  assert.equal(rescheduled.data.slots[0].major,'CS');
 }finally{await mongoose.disconnect();await db.stop();}
});
