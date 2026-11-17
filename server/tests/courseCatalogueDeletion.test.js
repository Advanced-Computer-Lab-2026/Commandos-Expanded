import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import app from '../server.js';
import Course from '../models/Course.js';
import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import { getMyProcessedSchedule } from '../services/studentScheduleViewService.js';
import { createCourse, deleteCourse, importCourses } from '../services/courseCatalogueService.js';
import { updateCourseOffering } from '../controllers/courseOfferingController.js';
import { validateOfferingSetup } from '../services/courseOfferingService.js';

test('referenced catalogue deletion is blocked and legacy deleted courses retain historical details', {timeout:30000},async()=>{
 const previousSecret=process.env.JWT_SECRET;
 process.env.JWT_SECRET='course-deletion-test-secret';
 const database=await MongoMemoryReplSet.create({replSet:{count:1}});
 let server;
 try {
  await mongoose.connect(database.getUri());
  await Promise.all([Course,User,AcademicTerm,CourseOffering,Schedule,ScheduleTemplate].map(model=>model.init()));
  const account=(name,role,extra={})=>User.create({fullName:name,email:name.toLowerCase()+(role.includes('Student')?'@student.guc.edu.eg':'@guc.edu.eg'),password:'test-password',role,major:'CS',currentSemester:1,...extra});
  const [admin,coordinator,normal,advising]=await Promise.all([account('DeleteAdmin','Administrator'),account('DeleteCoordinator','Coordinator'),account('DeleteNormal','Normal Student'),account('DeleteAdvising','Advising Student')]);
  const courseInput={code:'DELETE101',name:'Retained Course',creditHours:2,totalHours:2,lectureHours:2,courseType:'core',major:'Both',recommendedSemester:1,offeringSeason:'Winter',prerequisites:[]};
  const course=await Course.create(courseInput);
  const dependent=await Course.create({...courseInput,code:'DEPENDENT201',prerequisites:[course._id],prerequisiteCodes:[course.code]});
  // Records from before the deletion field existed must remain in active lists.
  await Course.collection.updateOne({_id:dependent._id},{$unset:{isDeleted:1}});
  const now=Date.now(), day=86400000;
  const term=await AcademicTerm.create({name:'Deletion term',academicYear:'2026/2027',season:'Winter',isCurrent:true,termStartDate:new Date(now-day),termEndDate:new Date(now+60*day),teachingStartDate:new Date(now),teachingEndDate:new Date(now+59*day),advisingDeadline:new Date(now+30*day),normalStudentSwapDeadline:new Date(now+30*day)});
  const offering=await CourseOffering.create({course:course._id,term:term._id,academicYear:term.academicYear,season:term.season,eligibleMajorGroups:[{major:'Both',semester:1}],isPublished:true,slots:[{major:'Both',componentType:'lecture',groupNumber:'1',day:'Sunday',startTime:'08:15',endTime:'09:45',room:'History room',maxCapacity:20,assignedStudentCount:1,remainingCapacity:19}]});
  const slot={...offering.slots[0].toObject(),course:course._id,courseOffering:offering._id,slotId:offering.slots[0]._id};
  const template=await ScheduleTemplate.create({term:term._id,major:'CS',semester:1,studyGroup:'1',courseIds:[course._id],courseCodes:[course.code],slots:[slot],isPublished:true});
  const schedule=await Schedule.create({student:normal._id,term:term._id,sourceTemplate:template._id,scheduleType:'Standard',status:'Processed',studyGroup:'1',allowedCreditHours:34,selectedCourses:[{course:course._id}],assignedSlots:[slot]});
  await User.updateOne({_id:normal._id},{$set:{academicResults:[{course:course._id,courseCode:course.code,grade:'A',academicYear:'2025/2026',season:'Winter',outcome:'Passed'}],completedCourses:[{course:course._id,grade:'A',academicYear:'2025/2026',season:'Winter'}]}});
  await User.updateOne({_id:advising._id},{$set:{academicResults:[{courseCode:course.code,grade:'F',academicYear:'2025/2026',season:'Winter',outcome:'Failed'}],failedCourses:[course._id]}});
  const before=await Promise.all([Schedule.findById(schedule._id).lean(),ScheduleTemplate.findById(template._id).lean(),CourseOffering.findById(offering._id).lean(),User.findById(normal._id).lean(),User.findById(advising._id).lean(),Course.findById(dependent._id).lean()]);
  const timetableBefore=await getMyProcessedSchedule(normal);
  server=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  const request=async(path,method='GET',body,actor=admin)=>{
   const response=await fetch('http://127.0.0.1:'+server.address().port+'/api'+path,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+jwt.sign({},process.env.JWT_SECRET,{subject:String(actor._id)})},...(body===undefined?{}:{body:JSON.stringify(body)})});
   return {status:response.status,body:response.status===204?null:await response.json()};
  };
  assert.equal((await request('/course-catalogue/'+course.id,'DELETE',{},coordinator)).status,403);
  assert.equal((await request('/course-catalogue/'+course.id,'DELETE',{updatedAt:new Date(0).toISOString()})).status,409);
  assert.equal((await Course.findById(course.id)).isDeleted,false);
  const semesterOne = await request('/course-catalogue?semester=1&limit=100');
  assert.equal(semesterOne.status,200); assert.equal(semesterOne.body.total,2);
  assert.ok(semesterOne.body.items.every(item=>item.recommendedSemester===1));
  const semesterPrerequisites = semesterOne.body.items.find(item=>item._id===dependent.id);
  assert.equal(semesterPrerequisites.prerequisites[0].code,course.code);
  const combinedSemester = await request('/course-catalogue?semester=1&search=DEPENDENT&major=Both&courseType=core');
  assert.equal(combinedSemester.body.total,1); assert.equal(combinedSemester.body.items[0]._id,dependent.id);
  assert.equal((await request('/course-catalogue?semester=2')).body.total,0);
  for(const value of ['0','11','1.5','invalid']) assert.equal((await request('/course-catalogue?semester='+value)).status,400);
  const courseBefore=await Course.findById(course.id).lean();
  const blocked=await request('/course-catalogue/'+course.id,'DELETE',{updatedAt:course.updatedAt.toISOString()});
  assert.equal(blocked.status,409,JSON.stringify(blocked.body));
  assert.match(blocked.body.message,/Remove those references first/);
  assert.deepEqual(blocked.body.details,['prerequisites','course offerings','student schedules','schedule templates','academic records']);
  assert.deepEqual(await Course.findById(course.id).lean(),courseBefore,'blocked deletion changes no course fields');
  assert.deepEqual(await Promise.all([Schedule.findById(schedule._id).lean(),ScheduleTemplate.findById(template._id).lean(),CourseOffering.findById(offering._id).lean(),User.findById(normal._id).lean(),User.findById(advising._id).lean(),Course.findById(dependent._id).lean()]),before);
  assert.equal((await request('/course-catalogue/'+course.id)).status,200);
  // Legacy records already deleted before this guard still need readable history.
  await Course.collection.updateOne({_id:course._id},{$set:{isDeleted:true,deletedAt:new Date()}});
  const stored=await Course.findById(course.id);
  assert.equal(stored.isDeleted,true);
  assert.ok(stored.deletedAt instanceof Date);
  assert.equal(stored.name,course.name);
  const catalogue=await request('/course-catalogue?limit=100');
  assert.equal(catalogue.body.total,1);
  assert.equal(catalogue.body.items[0]._id,dependent.id);
  assert.equal(catalogue.body.items[0].prerequisites[0].code,course.code);
  assert.equal(catalogue.body.items[0].prerequisites[0].name,course.name);
  assert.equal((await request('/course-catalogue?search=DELETE')).body.total,0);
  assert.equal((await request('/course-catalogue/'+course.id)).status,404);
  assert.equal((await request('/course-catalogue/'+course.id,'PATCH',{name:'Changed history'})).status,404);
  assert.equal((await request('/course-catalogue/'+course.id,'DELETE')).status,409);
  const after=await Promise.all([Schedule.findById(schedule._id).lean(),ScheduleTemplate.findById(template._id).lean(),CourseOffering.findById(offering._id).lean(),User.findById(normal._id).lean(),User.findById(advising._id).lean(),Course.findById(dependent._id).lean()]);
  assert.deepEqual(after,before,'deletion changes no dependent records or capacity counts');
  assert.deepEqual(await getMyProcessedSchedule(normal),timetableBefore);
  const readTemplate=await request('/schedule-templates/'+template.id,'GET',undefined,coordinator);
  assert.equal(readTemplate.status,200,JSON.stringify(readTemplate.body));
  assert.equal(readTemplate.body.courseIds[0].name,course.name);
  assert.equal(readTemplate.body.slots[0].course.code,course.code);
  for(const student of [normal,advising]){
   const history=await request('/academic-history/'+student.id,'GET',undefined,coordinator);
   assert.equal(history.status,200,JSON.stringify(history.body));
   assert.ok(history.body.transcript.every(row=>row.courseCode===course.code && row.courseName===course.name && row.creditHours===2));
   assert.ok(!history.body.remaining.some(row=>row.courseCode===course.code));
   assert.ok(history.body.remaining.find(row=>row.courseCode===dependent.code).prerequisites.includes(course.code));
   if(student.id===normal.id){assert.equal(history.body.completed[0].courseName,course.name);assert.equal(history.body.current[0].courseName,course.name);assert.equal(history.body.student.completedHours,2);}
   else assert.equal(history.body.failed[0].name,course.name);
  }
  const retained=await request('/course-catalogue/'+dependent.id,'PATCH',{name:'Dependent edited',updatedAt:dependent.updatedAt.toISOString()});
  assert.equal(retained.status,200,JSON.stringify(retained.body));
  assert.equal(retained.body.prerequisites[0].code,course.code);
  assert.deepEqual(retained.body.prerequisiteCodes,[course.code]);
  const newPrerequisite=await request('/course-catalogue','POST',{...courseInput,code:'NEW301',prerequisites:[course.id]});
  assert.equal(newPrerequisite.status,400);
  await assert.rejects(importCourses(Buffer.from('code,name,credithours,coursetype,major,recommendedsemester,offeringseason,prerequisites\nCSV401,CSV Course,2,core,Both,1,Winter,DELETE101')), {status:400});
  await assert.rejects(validateOfferingSetup({courseId:course.id,termId:term.id}),{status:404});
  const response={statusCode:200,status(code){this.statusCode=code;return this;},json(data){this.data=data;return this;}};
  await updateCourseOffering({params:{id:offering.id},body:{assignedInstructors:[]}},response);
  assert.equal(response.statusCode,200,JSON.stringify(response.data));
  const unreferenced=await Course.create({...courseInput,code:'UNREFERENCED'});
  assert.equal((await request('/course-catalogue/'+unreferenced.id,'DELETE')).status,204);
  assert.equal(await Course.findById(unreferenced.id),null);
  assert.equal((await request('/course-catalogue/'+unreferenced.id)).status,404);
  assert.equal((await request('/course-catalogue/'+unreferenced.id,'DELETE')).status,404);
  assert.ok(!(await request('/academic-history/'+normal.id,'GET',undefined,coordinator)).body.remaining.some(row=>row.courseCode===unreferenced.code));
  const removedPrerequisite=await request('/course-catalogue/'+dependent.id,'PATCH',{prerequisites:[]});
  assert.equal(removedPrerequisite.status,200);
  assert.equal((await request('/course-catalogue/'+dependent.id,'PATCH',{prerequisites:[course.id]})).status,400);
 }finally{
  if(server)await new Promise(resolve=>server.close(resolve));
  await mongoose.disconnect();await database.stop();
  if(previousSecret===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=previousSecret;
 }
});

test('every stored course reference blocks deletion until removed, including legacy code-only records', {timeout:30000},async t=>{
 const database=await MongoMemoryReplSet.create({replSet:{count:1}});
 try {
  await mongoose.connect(database.getUri());
  await Course.init();
  const course=await Course.create({code:'CSEN 501',name:'Referenced course',creditHours:4,totalHours:4,lectureHours:4,courseType:'core',major:'Both',recommendedSemester:5,offeringSeason:'Winter'});
  const id=course._id, code=' csen501 ';
  // Raw isolated fixtures cover legacy records without depending on unrelated workflow validators.
  const cases=[
   ['Course','prerequisite ID',{prerequisites:[id]},'prerequisites'],
   ['Course','deleted prerequisite record',{isDeleted:true,prerequisites:[id]},'prerequisites'],
   ['Course','prerequisite cached code',{prerequisiteCodes:[code]},'prerequisites'],
   ['CourseOffering','offering course',{course:id},'course offerings'],
   ['Schedule','selected course ID',{selectedCourses:[{course:id}]},'student schedules'],
   ['Schedule','selected cached code',{selectedCourses:[{courseCode:code}]},'student schedules'],
   ['Schedule','assigned slot',{assignedSlots:[{course:id}]},'student schedules'],
   ['ScheduleTemplate','template course ID',{courseIds:[id]},'schedule templates'],
   ['ScheduleTemplate','template cached code',{courseCodes:[code]},'schedule templates'],
   ['ScheduleTemplate','template slot',{slots:[{course:id}]},'schedule templates'],
   ['User','academic result ID',{academicResults:[{course:id}]},'academic records'],
   ['User','academic result cached code',{academicResults:[{courseCode:code}]},'academic records'],
   ['User','completed course ID',{completedCourses:[{course:id}]},'academic records'],
   ['User','completed cached code',{completedCourses:[{courseCode:code}]},'academic records'],
   ['User','failed course',{failedCourses:[id]},'academic records'],
   ['User','unattended course',{unattendedCourses:[id]},'academic records'],
   ['GraduationPlan','graduation plan ID',{termsPlan:[{courses:[{course:id}]}]},'graduation plans'],
   ['GraduationPlan','graduation plan cached code',{termsPlan:[{courses:[{courseCode:code}]}]},'graduation plans'],
   ['ExtraHoursRequest','extra-hours course ID',{requestedCourses:[{course:id}]},'extra-hours requests'],
   ['ExtraHoursRequest','extra-hours cached code',{requestedCourses:[{courseCode:code}]},'extra-hours requests'],
   ['MandatoryRemovalRequest','resolved mandatory removal',{course:id,status:'Rejected'},'mandatory-course removal requests'],
   ['SlotChangeRequest','resolved slot change',{course:id,status:'Withdrawn'},'slot-change requests'],
   ['ExitExamRequest','resolved exit exam',{course:id,status:'Rejected'},'exit-exam requests'],
   ['SwapRequest','completed swap cached code',{requesterCourseCodes:[code],status:'Completed'},'swap requests'],
  ];
  const before=await Course.findById(id).lean();
  for(const [model,name,fields,label] of cases)await t.test(name,async()=>{
   const Model=mongoose.model(model);
   const result=await Model.collection.insertOne({marker:'reference fixture',...fields});
   const referenceBefore=await Model.collection.findOne({_id:result.insertedId});
   await assert.rejects(deleteCourse(course.id,{updatedAt:course.updatedAt.toISOString()}),error=>{
    assert.equal(error.status,409);
    assert.deepEqual(error.details,[label]);
    assert.match(error.message,/Cannot delete CSEN 501/);
    assert.match(error.message,/Remove those references first/);
    return true;
   });
   assert.deepEqual(await Course.findById(id).lean(),before,'blocked deletion saves no course changes');
   assert.deepEqual(await Model.collection.findOne({_id:result.insertedId}),referenceBefore,'no reference is removed automatically');
   await Model.collection.deleteOne({_id:result.insertedId});
  });
  // Similar codes and references to another ID must not falsely block this course.
  const other=await User.collection.insertOne({academicResults:[{courseCode:'CSEN5010'},{course:new mongoose.Types.ObjectId()}]});
  const unrelatedBefore=await User.collection.findOne({_id:other.insertedId});
  await deleteCourse(course.id,{updatedAt:course.updatedAt.toISOString()});
  assert.equal(await Course.findById(id),null);
  assert.deepEqual(await User.collection.findOne({_id:other.insertedId}),unrelatedBefore);
 }finally{await mongoose.disconnect();await database.stop();}
});

test('permanent deletion releases the code for CSV re-import and can remove unreferenced legacy deleted courses', {timeout:30000},async()=>{
 const database=await MongoMemoryReplSet.create({replSet:{count:1}});
 try {
  await mongoose.connect(database.getUri());
  await Course.init();
  const values={code:'HUMA 101',name:'Introduction to Humanities',creditHours:2,totalHours:2,lectureHours:2,courseType:'huma',major:'Both',recommendedSemester:1,offeringSeason:'All'};
  const original=await Course.create(values);
  await assert.rejects(deleteCourse(original.id,{updatedAt:new Date(0).toISOString()}),{status:409});
  assert.ok(await Course.findById(original.id));
  await deleteCourse(original.id,{updatedAt:original.updatedAt.toISOString()});
  assert.equal(await Course.findById(original.id),null);
  assert.equal(await Course.countDocuments({code:values.code}),0);
  const csv=Buffer.from('code,name,creditHours,courseType,facultyMajor,recommendedSemester,offeringSeason,prerequisites\nHUMA 101,Introduction to Humanities,2,huma,BOTH,1,All,');
  const preview=await importCourses(csv,{preview:true});
  assert.equal(preview.created,1);
  assert.equal(preview.updated,0);
  assert.equal(await Course.countDocuments({code:values.code}),0,'preview never recreates the course');
  assert.deepEqual(await importCourses(csv),{success:true,count:1,created:1,updated:0});
  const recreated=await Course.findOne({code:values.code});
  assert.notEqual(recreated.id,original.id);
  assert.equal(recreated.isDeleted,false);
  assert.equal(recreated.name,values.name);
  await Course.collection.updateOne({_id:recreated._id},{$set:{isDeleted:true,deletedAt:new Date()}});
  await deleteCourse(recreated.id);
  assert.equal(await Course.findById(recreated.id),null);
 }finally{await mongoose.disconnect();await database.stop();}
});

test('concurrent prerequisite creation and deletion cannot leave a dangling course reference', {timeout:30000},async()=>{
 const database=await MongoMemoryReplSet.create({replSet:{count:1}});
 try {
  await mongoose.connect(database.getUri());
  await Course.init();
  const values={name:'Concurrent course',creditHours:2,totalHours:2,lectureHours:2,courseType:'core',major:'Both',recommendedSemester:1,offeringSeason:'Winter'};
  const target=await Course.create({...values,code:'TARGET'});
  const [creation,deletion]=await Promise.allSettled([
   createCourse({...values,code:'DEPENDENT',prerequisites:[target.id]}),
   deleteCourse(target.id),
  ]);
  assert.ok(creation.status==='fulfilled'||deletion.status==='fulfilled');
  assert.ok(creation.status==='rejected'||deletion.status==='rejected');
  const dependent=await Course.findOne({code:'DEPENDENT'});
  if(dependent){
   assert.ok(await Course.findById(target.id),'a saved prerequisite must remain in the catalogue');
   assert.equal(String(dependent.prerequisites[0]),target.id);
   assert.equal(deletion.reason.status,409);
  }else{
   assert.equal(await Course.findById(target.id),null);
   assert.equal(creation.reason.status,400);
  }
 }finally{await mongoose.disconnect();await database.stop();}
});
