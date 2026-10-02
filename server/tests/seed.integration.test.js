// Explicit shared-development API verification; run only after npm run seed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import dns from 'node:dns';
import app from '../server.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import { DEVELOPMENT_PASSWORD, stableId } from '../scripts/seedSupport.js';

test('seeded logins and Requirements 16–21 persist through the real API', { timeout:120000 }, async()=>{
  assert.notEqual(process.env.NODE_ENV,'production');
  dns.setServers(['8.8.8.8','8.8.4.4']);
  await mongoose.connect(process.env.MONGO_URI,{autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:10000});
  let server,token,temporaryCourse,temporaryTerm,editedTerm,editedCourse,deletedCourse;
  const password=process.env.SEED_DEV_PASSWORD||DEVELOPMENT_PASSWORD;
  const tag='SEED-QA-'+randomUUID().toUpperCase();
  try {
    assert.ok(!['sample_mflix','admin','config','local'].includes(mongoose.connection.name));
    server=app.listen(0,'127.0.0.1');
    await new Promise(resolve=>server.once('listening',resolve));
    const base='http://127.0.0.1:'+server.address().port+'/api';
    async function request(path,method='GET',body) {
      const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
      return {status:response.status,data:response.status===204?null:await response.json()};
    }
    for(const [email,role] of [
      ['dev.admin@guc.edu.eg','Administrator'],['dev.coordinator@guc.edu.eg','Coordinator'],
      ['dev.advisor1@guc.edu.eg','Advisor'],['dev.amira.hassan@student.guc.edu.eg','Normal Student'],
      ['dev.maya.saleh@student.guc.edu.eg','Advising Student'],
    ]) {
      const login=await request('/auth/login','POST',{email,password});
      assert.equal(login.status,200);assert.equal(login.data.user.role,role);
      if(role==='Administrator')token=login.data.token;
    }
    assert.equal((await request('/auth/login','POST',{email:'dev.heba.essam@student.guc.edu.eg',password})).status,401);
    assert.equal((await request('/auth/me')).data.user.role,'Administrator');
    const terms=await request('/academic-terms?search=Development&limit=20');
    assert.equal(terms.status,200);assert.ok(terms.data.total>=5);
    const first=await request('/course-catalogue?limit=10&page=1');
    const second=await request('/course-catalogue?limit=10&page=2');
    assert.equal(first.status,200);assert.ok(first.data.total>=50);
    assert.equal(first.data.items.length,10);assert.equal(second.data.items.length,10);
    assert.ok(!second.data.items.some(c=>first.data.items.some(other=>other._id===c._id)));
    const electives=await request('/course-catalogue?search=DEVE&courseType=elective&limit=20');
    assert.equal(electives.data.total,10);
    const core=await Course.findOne({code:'CSEN 301'}).lean();
    const details=await request('/course-catalogue/'+core._id);
    assert.equal(details.status,200);assert.ok(details.data.prerequisites.every(p=>p.code&&p.name));
    assert.equal((await request('/course-catalogue/'+core._id,'DELETE')).status,409);

    const term=await AcademicTerm.findById(stableId('AcademicTerm','spring-2027')).lean();
    assert.ok(term);
    const changedTerm=await request('/academic-terms/'+term._id,'PATCH',{name:term.name+' API verification',updatedAt:term.updatedAt});
    assert.equal(changedTerm.status,200,JSON.stringify(changedTerm.data));
    editedTerm={original:term,revision:changedTerm.data.updatedAt};
    assert.equal((await request('/academic-terms/'+term._id)).data.name,changedTerm.data.name);
    assert.equal((await AcademicTerm.findById(term._id)).name,changedTerm.data.name);
    const restoredTerm=await request('/academic-terms/'+term._id,'PATCH',{name:term.name,updatedAt:changedTerm.data.updatedAt});
    assert.equal(restoredTerm.status,200);editedTerm=null;

    const course=await Course.findById(stableId('Course','DEVE 710')).lean();
    assert.ok(course);
    const changedCourse=await request('/course-catalogue/'+course._id,'PATCH',{name:course.name+' API verification',updatedAt:course.updatedAt});
    assert.equal(changedCourse.status,200,JSON.stringify(changedCourse.data));
    editedCourse={original:course,revision:changedCourse.data.updatedAt};
    assert.equal((await request('/course-catalogue/'+course._id)).data.name,changedCourse.data.name);
    assert.equal((await Course.findById(course._id)).name,changedCourse.data.name);
    assert.equal((await request('/course-catalogue/'+course._id,'DELETE',{updatedAt:changedCourse.data.updatedAt})).status,204);
    deletedCourse=course;editedCourse=null;
    assert.equal(await Course.findById(course._id),null);
    assert.equal((await request('/course-catalogue/'+course._id)).status,404);
    // Restore only the fixture just deleted, including its original identity.
    await new Course(course).save();deletedCourse=null;

    const termInput=Object.fromEntries(['academicYear','season','termStartDate','termEndDate','teachingStartDate','teachingEndDate','advisingDeadline','normalStudentSwapDeadline'].map(k=>[k,term[k]]));
    const createdTerm=await request('/academic-terms','POST',{...termInput,name:tag});
    assert.equal(createdTerm.status,201,JSON.stringify(createdTerm.data));temporaryTerm=createdTerm.data._id;
    assert.ok(await AcademicTerm.findById(temporaryTerm));
    const createdCourse=await request('/course-catalogue','POST',{code:tag,name:'Development API Creation Check',creditHours:4,lectureHours:2,tutorialHours:2,labHours:0,courseType:'elective',faculty:'MET',major:'Both',recommendedSemester:7,offeringSeason:'All',prerequisites:[]});
    assert.equal(createdCourse.status,201,JSON.stringify(createdCourse.data));temporaryCourse=createdCourse.data._id;
    assert.ok(await Course.findById(temporaryCourse));
    assert.equal((await request('/course-catalogue/'+temporaryCourse,'DELETE')).status,204);temporaryCourse=null;
  } finally {
    // Conditional exact-ID cleanup cannot overwrite a teammate's concurrent edit.
    if(editedTerm) {
      const result=await AcademicTerm.updateOne({_id:editedTerm.original._id,updatedAt:new Date(editedTerm.revision)},{$set:{name:editedTerm.original.name}});
      assert.equal(result.matchedCount,1,'Term was concurrently edited; manual review needed.');
    }
    if(editedCourse) {
      const result=await Course.updateOne({_id:editedCourse.original._id,updatedAt:new Date(editedCourse.revision)},{$set:{name:editedCourse.original.name}});
      assert.equal(result.matchedCount,1,'Course was concurrently edited; manual review needed.');
    }
    if(deletedCourse&&!await Course.exists({_id:deletedCourse._id}))await new Course(deletedCourse).save();
    if(temporaryCourse)await Course.deleteOne({_id:temporaryCourse,code:tag});
    if(temporaryTerm)await AcademicTerm.deleteOne({_id:temporaryTerm,name:tag});
    if(server)await new Promise(resolve=>server.close(resolve));
    await mongoose.disconnect();
  }
});
