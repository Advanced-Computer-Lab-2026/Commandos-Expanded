import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import app from '../server.js';
import User from '../models/User.js';
import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
import { hasTermEnded } from '../../client/src/components/admin/termDates.js';

test('term form expiry includes the end day and uses the original term',()=>{
  const term={termEndDate:'2026-10-02T00:00:00Z'};
  assert.equal(hasTermEnded(term,new Date('2026-10-02T23:59:59.999Z')),false);
  assert.equal(hasTermEnded(term,new Date('2026-10-03T00:00:00Z')),true);
  assert.equal(hasTermEnded(null),false);
});

test('admin APIs reject mismatched course hours and every edit to an ended term without changing data', {timeout:120000},async()=>{
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'isolated-business-rule-test-secret';
  const replset=await MongoMemoryReplSet.create({replSet:{count:1}});
  let server;
  try {
    await mongoose.connect(replset.getUri());
    await Promise.all([User.init(),Course.init(),AcademicTerm.init()]);
    const admin=await User.create({fullName:'Business Rule Administrator',email:'business.rules@guc.edu.eg',password:await bcrypt.hash('Isolated-test-password!',10),role:'Administrator'});
    const token=jwt.sign({},process.env.JWT_SECRET,{subject:String(admin._id),algorithm:'HS256'});
    server=app.listen(0,'127.0.0.1');
    await new Promise(resolve=>server.once('listening',resolve));
    const base='http://127.0.0.1:'+server.address().port+'/api';
    async function request(path,method,body) {
      const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});
      return {status:response.status,data:await response.json()};
    }
    const input={code:'RULE 101',name:'Consistent Hours',creditHours:6,lectureHours:2,tutorialHours:2,labHours:2,courseType:'core',major:'Both',faculty:'MET',recommendedSemester:1,offeringSeason:'Winter',prerequisites:[]};
    assert.equal((await request('/course-catalogue','POST',{...input,creditHours:5})).status,400);
    assert.equal(await Course.countDocuments(),0);
    const created=await request('/course-catalogue','POST',input);
    assert.equal(created.status,201);
    const id=created.data._id;
    const beforeCourse=await Course.findById(id).lean();
    for(const patch of [{creditHours:5},{lectureHours:3},{labHours:0}]) {
      assert.equal((await request('/course-catalogue/'+id,'PATCH',patch)).status,400);
      assert.deepEqual(await Course.findById(id).lean(),beforeCourse);
    }
    assert.equal((await request('/course-catalogue/'+id,'PATCH',{creditHours:8,lectureHours:4})).status,200);
    const changed=await Course.findById(id);
    assert.equal(changed.creditHours,8);assert.equal(changed.totalHours,8);

    const day=86400000, today=new Date();today.setUTCHours(0,0,0,0);
    function termInput(name,endOffset) {
      const end=+today+endOffset*day, date=offset=>new Date(end+offset*day).toISOString();
      const year=new Date(end).getUTCFullYear();
      return {name,academicYear:year+'/'+(year+1),season:'Winter',termStartDate:date(-30),termEndDate:date(0),teachingStartDate:date(-29),teachingEndDate:date(-1),advisingDeadline:date(-7),normalStudentSwapDeadline:date(-4)};
    }
    const ended=await request('/academic-terms','POST',termInput('Ended Rule Term',-1));
    assert.equal(ended.status,201);
    const beforeTerm=await AcademicTerm.findById(ended.data._id).lean();
    for(const patch of [
      {name:'Cannot rename'}, {academicYear:'2030/2031'}, {season:'Spring'},
      {advisingDeadline:beforeTerm.advisingDeadline.toISOString()},
      {normalStudentSwapDeadline:beforeTerm.normalStudentSwapDeadline.toISOString()},
      {termStartDate:beforeTerm.termStartDate.toISOString()},
      {teachingStartDate:beforeTerm.teachingStartDate.toISOString()},
      {teachingEndDate:beforeTerm.teachingEndDate.toISOString()},
      {termEndDate:new Date(+today+30*day).toISOString()},
      {...termInput('Attempt to reopen',30)},
    ]) {
      const result=await request('/academic-terms/'+beforeTerm._id,'PATCH',patch);
      assert.equal(result.status,409,JSON.stringify(result.data));
      assert.deepEqual(await AcademicTerm.findById(beforeTerm._id).lean(),beforeTerm);
    }
    const ongoing=await request('/academic-terms','POST',termInput('Open Rule Term',30));
    assert.equal(ongoing.status,201);
    const deadline=new Date(+today+28*day).toISOString();
    assert.equal((await request('/academic-terms/'+ongoing.data._id,'PATCH',{name:'Open Term Edited',advisingDeadline:deadline})).status,200);
    const saved=await AcademicTerm.findById(ongoing.data._id);
    assert.equal(saved.name,'Open Term Edited');assert.equal(saved.advisingDeadline.toISOString(),deadline);
  } finally {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
    if(server)await new Promise(resolve=>server.close(resolve));
    await mongoose.disconnect();
    await replset.stop();
  }
});
