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
import { offeringSlotMajorError, offeringSlotDetailsError, allowedSlotMajors } from '../utils/offeringValidation.js';
import { offeringSlotMajorError as clientMajorError, offeringSlotDetailsError as clientDetailsError } from '../../client/src/utils/offeringValidation.js';
import { replaceEditedSlot } from '../../client/src/utils/offeringSlots.js';

const slot = componentType => ({ major: 'CS', componentType, groupNumber: '1', tutorialNumber: componentType === 'lecture' ? undefined : '1', day: 'Sunday', startTime: '08:00', endTime: '09:00', room: 'Test room', instructor: 'Test Instructor', maxCapacity: 10, assignedStudentCount: 0 });
for (const componentType of ['lecture', 'tutorial', 'lab']) {
  test(componentType + ': major must match both curriculum and selected offering groups', () => {
    const exclusive = { code: 'CSEN502', lectureHours: 2, tutorialHours: 2, labHours: 2 };
    for (const major of ['', undefined, 'DMET', 'Both', 'Other']) {
      const error = offeringSlotDetailsError({ ...slot(componentType), major }, exclusive, [{ major: 'Both', semester: 5 }]);
      assert.ok(error); assert.equal(error, clientDetailsError({ ...slot(componentType), major }, exclusive, [{ major: 'Both', semester: 5 }]));
    }
    for (const major of ['CS', 'MET', 'CSEN']) assert.equal(offeringSlotDetailsError({ ...slot(componentType), major }, exclusive, [{ major: 'CS', semester: 5 }]), '');
    const joint = { code: 'ELECTIVE9', courseType: 'elective', facultyMajor: 'BOTH', recommendedSemester: 9, lectureHours: 2, tutorialHours: 2, labHours: 2 };
    assert.deepEqual(allowedSlotMajors(joint, [{ major: 'CS', semester: 9 }]), ['CS']);
    assert.deepEqual(allowedSlotMajors(joint, [{ major: 'Both', semester: 9 }]), ['CS','DMET','Both']);
    for (const major of ['CS','DMET','Both']) assert.equal(offeringSlotMajorError(major,joint,[{major:'Both',semester:9}]),clientMajorError(major,joint,[{major:'Both',semester:9}]));
    assert.ok(offeringSlotMajorError('Both',joint,[{major:'CS',semester:9}]));
  });
  test(componentType + ': new assignment counts cannot be supplied and saved counts cannot be overwritten', () => {
    for (const count of [1, -1, 1.5, '0', null]) assert.throws(() => capacitySlots([{ ...slot(componentType), assignedStudentCount: count }]), {status:400});
    assert.equal(capacitySlots([slot(componentType)])[0].assignedStudentCount,0);
    const existing = [{ ...slot(componentType), _id: 'saved', assignedStudentCount: 3 }];
    const edited = { ...existing[0], major: 'Both', room: 'New room', assignedStudentCount: 999, remainingCapacity: 999, maxCapacity: 8 };
    assert.equal(capacitySlots([edited],existing)[0].assignedStudentCount,3);
    assert.equal(capacitySlots([edited],existing)[0].remainingCapacity,5);
    assert.equal(replaceEditedSlot(existing,edited)[0].assignedStudentCount,3);
    assert.equal(replaceEditedSlot(existing,edited)[0].major,'Both');
    assert.equal(replaceEditedSlot(existing,edited)[0].remainingCapacity,5);
    assert.throws(() => capacitySlots([{ ...edited, maxCapacity:2 }],existing),{status:400});
  });
}
test('invalid meeting edits are blocked on client and server', () => {
  const course = { code:'EDPT201', lectureHours:2 };
  for (const patch of [{startTime:'25:00'}, {endTime:'07:00'}, {endTime:'08:00'}, {day:'Bad'}, {room:''}, {groupNumber:''}, {maxCapacity:0}]) {
    const candidate={...slot('lecture'),...patch};
    assert.ok(offeringSlotDetailsError(candidate,course,[{major:'Both',semester:1}]));
    assert.equal(offeringSlotDetailsError(candidate,course,[{major:'Both',semester:1}]),clientDetailsError(candidate,course,[{major:'Both',semester:1}]));
  }
});
test('group assignment increments all components automatically, and major edits preserve eligible assignments', {timeout:30000}, async () => {
  const db=await MongoMemoryReplSet.create({replSet:{count:1}});
  try {
    await mongoose.connect(db.getUri());
    await Promise.all([Course.init(),CourseOffering.init(),AcademicTerm.init(),User.init(),Schedule.init(),ScheduleTemplate.init()]);
    const now=Date.now(), day=86400000;
    const term=await AcademicTerm.create({name:'Slot count term',academicYear:'2026/2027',season:'Winter',termStartDate:new Date(now-day),termEndDate:new Date(now+60*day),teachingStartDate:new Date(now),teachingEndDate:new Date(now+59*day),advisingDeadline:new Date(now+30*day),normalStudentSwapDeadline:new Date(now+30*day)});
    const course=await Course.create({code:'EDPT201',name:'Common Course',creditHours:6,totalHours:6,lectureHours:2,tutorialHours:2,labHours:2,courseType:'core',major:'Both',recommendedSemester:1,offeringSeason:'Winter'});
    const run=async (handler,body,id) => { const res={statusCode:200,status(code){this.statusCode=code;return this;},json(data){this.data=data;return this;}};await handler({body,params:{id}},res);return res; };
    const slots=['lecture','tutorial','lab'].map((type,index)=>({...slot(type),major:'MET',startTime:['08:00','09:00','10:00'][index],endTime:['09:00','10:00','11:00'][index],room:'Room '+index}));
    for (const invalid of [{...slots[0],assignedStudentCount:1},{...slots[0],major:''}]) {
      const result=await run(createCourseOffering,{course:course.id,term:term.id,slots:[invalid]});
      assert.equal(result.statusCode,400);assert.equal(await CourseOffering.countDocuments(),0);
    }
    const created=await run(createCourseOffering,{course:course.id,term:term.id,isPublished:true,slots});
    assert.equal(created.statusCode,201,JSON.stringify(created.data));
    const offeringId=created.data.id;
    assert.ok(created.data.slots.every(item=>item.major==='CS' && item.assignedStudentCount===0 && item.remainingCapacity===10));
    const templateBody=(studyGroup,major='CS')=>({term:term.id,major,semester:1,studyGroup,courseIds:[course.id],slots:created.data.slots.map(item=>({courseOffering:offeringId,slotId:String(item._id)})),isPublished:true});
    const template=await createTemplate(templateBody('G1'));
    const actor=await User.create({fullName:'Test Coordinator',email:'slot-coordinator@guc.edu.eg',password:'test-password',role:'Coordinator'});
    const student=await User.create({fullName:'First Student',email:'slot-first@student.guc.edu.eg',password:'test-password',role:'Normal Student',major:'CS',currentSemester:1});
    await assignStudentGroup(String(template._id),student.id,{updatedAt:template.updatedAt.toISOString(),expectedGroup:null,expectedVersion:0},actor);
    let saved=await CourseOffering.findById(offeringId);
    assert.ok(saved.slots.every(item=>item.assignedStudentCount===1 && item.remainingCapacity===9));
    const widened=await run(updateCourseOffering,{slots:saved.slots.map(item=>({...item.toObject(),major:'Both',assignedStudentCount:0,remainingCapacity:99}))},offeringId);
    assert.equal(widened.statusCode,200,JSON.stringify(widened.data));
    assert.ok(widened.data.slots.every(item=>item.major==='Both' && item.assignedStudentCount===1 && item.remainingCapacity===9));
    // Narrowing to the same major remains safe even with assigned students and templates.
    const narrowed=await run(updateCourseOffering,{slots:widened.data.slots.map(item=>({...item.toObject(),major:'CS'}))},offeringId);
    assert.equal(narrowed.statusCode,200,JSON.stringify(narrowed.data));
    assert.ok(narrowed.data.slots.every(item=>item.assignedStudentCount===1));
    const wrongMajor=await run(updateCourseOffering,{slots:narrowed.data.slots.map(item=>({...item.toObject(),major:'DMET'}))},offeringId);
    assert.equal(wrongMajor.statusCode,409);
    assert.ok((await CourseOffering.findById(offeringId)).slots.every(item=>item.major==='CS' && item.assignedStudentCount===1));
    // Referenced slots cannot be moved to a different study group.
    assert.equal((await run(updateCourseOffering,{slots:narrowed.data.slots.map(item=>({...item.toObject(),groupNumber:'2'}))},offeringId)).statusCode,409);
    // Compatible major and meeting detail edits remain allowed.
    const edited=await run(updateCourseOffering,{slots:narrowed.data.slots.map((item,index)=>({...item.toObject(),major:'Both',groupNumber:'1',tutorialNumber:index?'4':undefined,day:'Monday',startTime:['12:00','13:00','14:00'][index],endTime:['13:00','14:00','15:00'][index],room:'Updated '+index,instructor:'New Instructor',maxCapacity:12}))},offeringId);
    assert.equal(edited.statusCode,200,JSON.stringify(edited.data));
    assert.ok(edited.data.slots.every(item=>item.assignedStudentCount===1 && item.remainingCapacity===11 && item.major==='Both' && item.instructor==='New Instructor'));
    const snapshots=await Schedule.findOne({student:student._id});
    assert.ok(snapshots.assignedSlots.every(item=>item.day==='Monday' && item.groupNumber==='1'));
    const afterTemplate=await ScheduleTemplate.findById(template._id);
    assert.ok(afterTemplate.slots.every(item=>item.day==='Monday'));
    const second=await User.create({fullName:'Second Student',email:'slot-second@student.guc.edu.eg',password:'test-password',role:'Normal Student',major:'CS',currentSemester:1});
    await assignStudentGroup(String(afterTemplate._id),second.id,{updatedAt:afterTemplate.updatedAt.toISOString(),expectedGroup:null,expectedVersion:0},actor);
    saved=await CourseOffering.findById(offeringId);
    assert.ok(saved.slots.every(item=>item.assignedStudentCount===2 && item.remainingCapacity===10));
    const view=await run(getCourseOfferingById,{},offeringId);
    assert.equal(view.statusCode,200);assert.ok(view.data.slots.every(item=>item.assignedStudentCount===2));
    // A DMET template prevents restricting a shared slot even without DMET students.
    await createTemplate(templateBody('G1','DMET'));
    assert.equal((await run(updateCourseOffering,{slots:saved.slots.map(item=>({...item.toObject(),major:'CS'}))},offeringId)).statusCode,409);
    // New slots added during an update still start at zero and allow major edits while unused.
    const newSlot={...slot('lecture'),major:'DMET',groupNumber:'3',day:'Tuesday',room:'Unused'};
    assert.equal((await run(updateCourseOffering,{slots:[...saved.slots.map(item=>item.toObject()),{...newSlot,assignedStudentCount:2}]},offeringId)).statusCode,400);
    const added=await run(updateCourseOffering,{slots:[...saved.slots.map(item=>item.toObject()),newSlot]},offeringId);
    assert.equal(added.statusCode,200);assert.equal(added.data.slots.at(-1).assignedStudentCount,0);
    const changedUnused=await run(updateCourseOffering,{slots:added.data.slots.map((item,index)=>({...item.toObject(),major:index===3?'CS':item.major}))},offeringId);
    assert.equal(changedUnused.statusCode,200);assert.equal(changedUnused.data.slots.at(-1).major,'CS');
    const sharedUnused=await run(updateCourseOffering,{slots:changedUnused.data.slots.map((item,index)=>({...item.toObject(),major:index===3?'Both':item.major}))},offeringId);
    assert.equal(sharedUnused.statusCode,200);
    const dmetStudent=await User.create({fullName:'DMET Student',email:'slot-dmet@student.guc.edu.eg',password:'test-password',role:'Advising Student',major:'DMET',currentSemester:1});
    const allocated=sharedUnused.data.slots.at(-1);
    await Schedule.collection.insertOne({student:dmetStudent._id,term:term._id,scheduleType:'Advising',status:'Processed',allowedCreditHours:34,assignedSlots:[{...allocated.toObject(),course:course._id,courseOffering:sharedUnused.data._id,slotId:allocated._id}]});
    await CourseOffering.updateOne({_id:offeringId,'slots._id':allocated._id},{$inc:{'slots.$.assignedStudentCount':1,'slots.$.remainingCapacity':-1}});
    const advisingAllocated=await CourseOffering.findById(offeringId);
    assert.equal((await run(updateCourseOffering,{slots:advisingAllocated.slots.map((item,index)=>({...item.toObject(),major:index===3?'CS':item.major}))},offeringId)).statusCode,409);
    const compatible=await run(updateCourseOffering,{slots:advisingAllocated.slots.map((item,index)=>({...item.toObject(),major:index===3?'DMET':item.major}))},offeringId);
    assert.equal(compatible.statusCode,200);assert.equal(compatible.data.slots.at(-1).assignedStudentCount,1);
  } finally {await mongoose.disconnect();await db.stop();}
});
