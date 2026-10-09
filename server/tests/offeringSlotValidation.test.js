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

const slot = (componentType,index=0) => ({componentType,major:'Both',groupNumber:'1',tutorialNumber:componentType==='lecture'?undefined:'10',day:'Sunday',startTime:['08:00','09:00','10:00'][index],endTime:['09:00','10:00','11:00'][index],room:'Room '+index,instructor:'Instructor',maxCapacity:10,assignedStudentCount:0});
for (const componentType of ['lecture','tutorial','lab']) test(componentType + ' validates parent group and tutorial identity', () => {
  const course = {major:'Both',recommendedSemester:1,lectureHours:2,tutorialHours:2,labHours:2};
  assert.equal(offeringSlotDetailsError(slot(componentType),course),'');
  assert.equal(clientDetailsError(slot(componentType),course),'');
  assert.ok(offeringSlotDetailsError({...slot(componentType),groupNumber:' '},course));
  const cleaned = capacitySlots([{...slot(componentType),major:'DMET',tutorialNumber:'99'}])[0];
  assert.equal(cleaned.major,'DMET');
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
    const initialSlots=['lecture','tutorial','lab'].map((type,index)=>({...slot(type,index),major:'Both'}));
    const invalidCreate=await run(createCourseOffering,{course:course.id,term:term.id,isPublished:true,slots:[...initialSlots,{...slot('lab',2),groupNumber:'2',day:'Monday'}]});
    assert.equal(invalidCreate.statusCode,400);
    assert.match(invalidCreate.data.message,/already belongs to group 1/);
    assert.equal(await CourseOffering.countDocuments(),0);
    const created=await run(createCourseOffering,{course:course.id,term:term.id,isPublished:true,slots:initialSlots});
    assert.equal(created.statusCode,201,JSON.stringify(created.data));
    let stored=await CourseOffering.collection.findOne({_id:created.data._id});
    assert.ok(stored.slots.every(item=>item.major==='Both'&&(item.componentType==='lecture'?!item.tutorialNumber:item.tutorialNumber==='10')));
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
    await CourseOffering.collection.updateOne({_id:created.data._id},{$set:{'slots.0.major':'Both','slots.0.tutorialNumber':'Old'}});
    const viewed=await run(getCourseOfferingById,{},created.data.id);
    assert.equal(viewed.data.toJSON().slots[0].major,'Both');
    assert.equal(viewed.data.toJSON().slots[0].tutorialNumber,undefined);
    const saved=await CourseOffering.findById(created.data._id);
    const edited=await run(updateCourseOffering,{slots:saved.slots.map((item,index)=>({...item.toObject(),assignedStudentCount:0,maxCapacity:12,room:'Changed room '+index}))},saved.id);
    assert.equal(edited.statusCode,200,JSON.stringify(edited.data));
    stored=await CourseOffering.collection.findOne({_id:saved._id});
    assert.ok(stored.slots.every(item=>item.major==='Both'&&(item.componentType==='lecture'?!item.tutorialNumber:item.tutorialNumber==='10')&&item.assignedStudentCount===1&&item.remainingCapacity===11));
    assert.ok((await Schedule.findOne({student:student._id})).assignedSlots.every(item=>item.groupNumber==='1' && (item.componentType==='lecture' || item.tutorialNumber==='10')));
    assert.equal((await ScheduleTemplate.findById(template._id)).studyGroup,'1');
    for (const patch of [{groupNumber:'2'}, {tutorialNumber:'11'}]) {
      const changed=stored.slots.map((item,index)=>index===1?{...item,...patch}:item);
      assert.equal((await run(updateCourseOffering,{slots:changed},saved.id)).statusCode,patch.groupNumber ? 400 : 409);
      assert.equal((await Schedule.findOne({student:student._id})).assignedSlots.find(item=>item.componentType==='tutorial').tutorialNumber,'10');
    }
    assert.equal((await run(updateCourseOffering,{slots:stored.slots.map(item=>({...item,maxCapacity:0}))},saved.id)).statusCode,400);
    assert.equal((await run(updateCourseOffering,{slots:[]},saved.id)).statusCode,400);
    const newSlots=['lecture','tutorial','lab'].map((type,index)=>({...slot(type,index),groupNumber:'2',tutorialNumber:type==='lecture'?undefined:'27',day:['Monday','Tuesday','Wednesday'][index]}));
    const added=await run(updateCourseOffering,{slots:[...stored.slots,...newSlots]},saved.id);
    assert.equal(added.statusCode,200,JSON.stringify(added.data));
    const withNewSlots=await CourseOffering.findById(saved.id);
    assert.equal(withNewSlots.slots.length,6);
    assert.deepEqual(withNewSlots.slots.slice(0,3).map(item=>[String(item._id),item.assignedStudentCount]),stored.slots.map(item=>[String(item._id),1]));
    assert.ok(withNewSlots.slots.slice(3).every(item=>item._id && item.assignedStudentCount===0 && item.remainingCapacity===10));
    assert.deepEqual(withNewSlots.slots.slice(3).map(item=>item.tutorialNumber),[undefined,'27','27']);
    const addedIds=withNewSlots.slots.slice(3).map(item=>String(item._id));
    const resized=await run(updateCourseOffering,{slots:withNewSlots.slots.map(item=>({...item.toObject(),maxCapacity:15}))},saved.id);
    assert.equal(resized.statusCode,200,JSON.stringify(resized.data));
    assert.deepEqual(resized.data.slots.slice(3).map(item=>String(item._id)),addedIds,'new server-generated IDs become stable persisted slot IDs');
    const beforeForgery=await CourseOffering.findById(saved.id).lean();
    for(const componentType of ['tutorial','lab']){
      const reused=await run(updateCourseOffering,{slots:[...beforeForgery.slots,{...slot(componentType,1),groupNumber:'3',tutorialNumber:'27',day:'Thursday'}]},saved.id);
      assert.equal(reused.statusCode,400,JSON.stringify(reused.data));
      assert.match(reused.data.message,/already belongs to group 2/);
      assert.deepEqual(await CourseOffering.findById(saved.id).lean(),beforeForgery);
    }
    const moved=await run(updateCourseOffering,{slots:beforeForgery.slots.map(item=>item.componentType==='tutorial' && item.groupNumber==='2'?{...item,groupNumber:'3'}:item)},saved.id);
    assert.equal(moved.statusCode,400,JSON.stringify(moved.data));
    assert.match(moved.data.message,/already belongs/);
    assert.deepEqual(await CourseOffering.findById(saved.id).lean(),beforeForgery);

    const forged=await run(updateCourseOffering,{slots:[...beforeForgery.slots,{...newSlots[0],_id:String(new mongoose.Types.ObjectId())}]},saved.id);
    assert.equal(forged.statusCode,400);
    assert.match(forged.data.message,/Unknown slot ID/);
    assert.deepEqual(await CourseOffering.findById(saved.id).lean(),beforeForgery);

  } finally {await mongoose.disconnect();await db.stop();}
});
