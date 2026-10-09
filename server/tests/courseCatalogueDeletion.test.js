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
import { importCourses } from '../services/courseCatalogueService.js';
import { updateCourseOffering } from '../controllers/courseOfferingController.js';
import { validateOfferingSetup } from '../services/courseOfferingService.js';

test('catalogue deletion hides the course while schedules, prerequisites and academic records remain intact', {timeout:30000},async()=>{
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
  const deleted=await request('/course-catalogue/'+course.id,'DELETE',{updatedAt:course.updatedAt.toISOString()});
  assert.equal(deleted.status,204,JSON.stringify(deleted.body));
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
  assert.equal((await request('/course-catalogue/'+course.id,'DELETE')).status,404);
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
  assert.equal((await Course.findById(unreferenced.id)).isDeleted,true);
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
