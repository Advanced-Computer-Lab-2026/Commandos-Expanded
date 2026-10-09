import {getMyProcessedSchedule} from '../services/studentScheduleViewService.js';
import {createSchedulePrintHtml, createSchedulePdf} from '../services/schedulePdfExportService.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import AcademicTerm from '../models/AcademicTerm.js';
import User from '../models/User.js';
import Schedule from '../models/Schedule.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import { createCourseOffering, updateCourseOffering, getCourseOfferingById, capacitySlots } from '../controllers/courseOfferingController.js';
import { createTemplate, assignStudentGroup } from '../services/scheduleTemplateService.js';
import { offeringSlotDetailsError } from '../utils/offeringValidation.js';
import { offeringSlotDetailsError as clientDetailsError } from '../../client/src/utils/offeringValidation.js';

const slot = (componentType,index=0) => ({componentType,groupNumber:'1',tutorialNumber:componentType==='lecture'?undefined:'10',day:'Sunday',startTime:['08:00','09:00','10:00'][index],endTime:['09:00','10:00','11:00'][index],room:'Room '+index,instructor:'Instructor',maxCapacity:10,assignedStudentCount:0});
for (const componentType of ['lecture','tutorial','lab']) test(componentType + ' validates parent group and tutorial identity', () => {
  const course = {lectureHours:2,tutorialHours:2,labHours:2};
  assert.equal(offeringSlotDetailsError(slot(componentType),course),'');
  assert.equal(clientDetailsError(slot(componentType),course),'');
  assert.ok(offeringSlotDetailsError({...slot(componentType),groupNumber:' '},course));
  const cleaned = capacitySlots([{...slot(componentType),major:'DMET',tutorialNumber:'99'}])[0];
  assert.equal('major' in cleaned,false);
  assert.equal(cleaned.tutorialNumber,componentType==='lecture'?undefined:'99');
  if(componentType !== 'lecture'){assert.ok(offeringSlotDetailsError({...slot(componentType),tutorialNumber:' '},course));assert.ok(clientDetailsError({...slot(componentType),tutorialNumber:' '},course));}
  assert.throws(()=>capacitySlots([{...slot(componentType),assignedStudentCount:1}]),{status:400});
});
test('slot edits preserve personalized assignments, capacities and template identity', {timeout:30000}, async () => {
  const db = await MongoMemoryReplSet.create({replSet:{count:1}});
  try {
    await mongoose.connect(db.getUri());
    await Promise.all([Course.init(),CourseOffering.init(),AcademicTerm.init(),User.init(),Schedule.init(),ScheduleTemplate.init()]);
    const now=Date.now(),day=86400000;
    const term=await AcademicTerm.create({name:'Slot term',isCurrent:true,academicYear:'2026/2027',season:'Winter',termStartDate:new Date(now-day),termEndDate:new Date(now+60*day),teachingStartDate:new Date(now),teachingEndDate:new Date(now+59*day),advisingDeadline:new Date(now+30*day),normalStudentSwapDeadline:new Date(now+30*day)});
    const course=await Course.create({code:'EDPT201',name:'Common',creditHours:6,totalHours:6,lectureHours:2,tutorialHours:2,labHours:2,courseType:'core',major:'Both',recommendedSemester:1,offeringSeason:'Winter'});
    const run=async(handler,body,id)=>{const res={statusCode:200,status(code){this.statusCode=code;return this;},json(data){this.data=data;return this;}};await handler({body,params:{id}},res);return res;};
    const created=await run(createCourseOffering,{course:course.id,term:term.id,isPublished:true,slots:['lecture','tutorial','lab'].map((type,index)=>({...slot(type,index),major:'DMET'}))});
    assert.equal(created.statusCode,201,JSON.stringify(created.data));
    let stored=await CourseOffering.collection.findOne({_id:created.data._id});
    assert.ok(stored.slots.every(item=>!('major' in item)&&(item.componentType==='lecture'?!item.tutorialNumber:item.tutorialNumber==='10')));
    const template=await createTemplate({term:term.id,major:'CS',semester:1,studyGroup:'1',courseIds:[course.id],slots:created.data.slots.map(item=>({courseOffering:created.data.id,slotId:String(item._id)})),isPublished:true});
    const actor=await User.create({fullName:'Coordinator',email:'slot-coordinator@guc.edu.eg',password:'test-password',role:'Coordinator'});
    const student=await User.create({fullName:'Student',email:'slot-student@student.guc.edu.eg',password:'test-password',role:'Normal Student',major:'CS',currentSemester:1});
    await assignStudentGroup(String(template._id),student.id,{updatedAt:template.updatedAt.toISOString(),expectedGroup:null,expectedVersion:0,tutorialNumber:'10'},actor);
    const personal=await getMyProcessedSchedule(student);
    assert.equal(personal.schedule.tutorialNumber,'10');
    await Schedule.updateOne({student:student._id},{$unset:{'assignedSlots.1.tutorialNumber':1}});
    assert.equal((await getMyProcessedSchedule(student)).slots.find(item=>item.componentType==='tutorial').tutorialNumber,'10','legacy advising/student snapshots recover missing numbers from the correct offering');
    assert.equal(personal.slots.length,3);
    assert.ok(personal.slots.filter(item=>item.componentType!=='lecture').every(item=>item.tutorialNumber==='10'));
    assert.match(createSchedulePrintHtml(personal),/Tutorial 10/);
    assert.equal((await createSchedulePdf(personal)).subarray(0,4).toString(),'%PDF');
    await CourseOffering.collection.updateOne({_id:created.data._id},{$set:{'slots.0.major':'DMET','slots.0.tutorialNumber':'Old'}});
    const viewed=await run(getCourseOfferingById,{},created.data.id);
    assert.equal('major' in viewed.data.toJSON().slots[0],false);
    assert.equal(viewed.data.toJSON().slots[0].tutorialNumber,undefined);
    const saved=await CourseOffering.findById(created.data._id);
    const edited=await run(updateCourseOffering,{slots:saved.slots.map((item,index)=>({...item.toObject(),assignedStudentCount:0,maxCapacity:12,room:'Changed room '+index}))},saved.id);
    assert.equal(edited.statusCode,200,JSON.stringify(edited.data));
    stored=await CourseOffering.collection.findOne({_id:saved._id});
    assert.ok(stored.slots.every(item=>!('major' in item)&&(item.componentType==='lecture'?!item.tutorialNumber:item.tutorialNumber==='10')&&item.assignedStudentCount===1&&item.remainingCapacity===11));
    assert.ok((await Schedule.findOne({student:student._id})).assignedSlots.every(item=>item.groupNumber==='1' && (item.componentType==='lecture' || item.tutorialNumber==='10')));
    assert.equal((await ScheduleTemplate.findById(template._id)).studyGroup,'1');
    for (const patch of [{groupNumber:'2'}, {tutorialNumber:'11'}]) {
      const changed=stored.slots.map((item,index)=>index===1?{...item,...patch}:item);
      assert.equal((await run(updateCourseOffering,{slots:changed},saved.id)).statusCode,409);
      assert.equal((await Schedule.findOne({student:student._id})).assignedSlots.find(item=>item.componentType==='tutorial').tutorialNumber,'10');
    }
    assert.equal((await run(updateCourseOffering,{slots:stored.slots.map(item=>({...item,maxCapacity:0}))},saved.id)).statusCode,400);
    assert.equal((await run(updateCourseOffering,{slots:[]},saved.id)).statusCode,400);
  } finally {await mongoose.disconnect();await db.stop();}
});
