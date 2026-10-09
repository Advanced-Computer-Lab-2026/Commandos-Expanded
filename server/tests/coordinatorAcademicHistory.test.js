import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import academicHistoryRoutes from '../routes/academicHistoryRoutes.js';
import User from '../models/User.js';
import Course from '../models/Course.js';

process.env.JWT_SECRET = 'coordinator-history-test-secret';

test('coordinators read normal and advising histories while other role access stays restricted', {timeout:30000}, async () => {
  const database = await MongoMemoryServer.create();
  let server;
  try {
    await mongoose.connect(database.getUri());
    const app = express();
    app.use('/api/academic-history',academicHistoryRoutes);
    app.use((error,req,res,next) => { void next; res.status(error.status || 500).json({message:error.message}); });
    server = app.listen(0,'127.0.0.1');
    await new Promise(resolve=>server.once('listening',resolve));
    const account = (name,role,extra={}) => User.create({fullName:name,email:name.toLowerCase()+(role.includes('Student')?'@student.guc.edu.eg':'@guc.edu.eg'),password:'test-password',role,major:'CS',currentSemester:3,...extra});
    const [coordinator,admin,advisor,normal,advising,other] = await Promise.all([
      account('Coordinator','Coordinator'),account('Administrator','Administrator'),account('Advisor','Advisor',{isAdvisingActive:true}),
      account('Normal','Normal Student'),account('Advising','Advising Student'),account('Other','Advising Student'),
    ]);
    const course = await Course.create({code:'CSEN 101',name:'Completed Course',creditHours:3,totalHours:3,lectureHours:3,courseType:'core',major:'Both',recommendedSemester:1,offeringSeason:'Winter'});
    for (const student of [normal,advising]) await User.updateOne({_id:student._id},{$set:{completedCourses:[{course:course._id,courseCode:course.code,creditHours:3,grade:'A',academicYear:'2025/2026',season:'Winter'}]}});
    const get = async (target,actor) => {
      const response = await fetch('http://127.0.0.1:'+server.address().port+'/api/academic-history/'+target,{headers:actor?{Authorization:'Bearer '+jwt.sign({},process.env.JWT_SECRET,{subject:String(actor._id)})}:{}});
      return {status:response.status,body:await response.json()};
    };
    for (const student of [normal,advising]) {
      const history = await get(String(student._id),coordinator);
      assert.equal(history.status,200,JSON.stringify(history.body));
      assert.equal(history.body.student.fullName,student.fullName);
      assert.equal(history.body.student.completedHours,3);
      assert.equal(history.body.completed[0].courseCode,course.code);
      assert.equal((await get(String(student._id),admin)).status,403);
      assert.equal((await get(String(student._id),normal)).status,403);
      const transcript = await get(String(student._id)+'/transcript?year=2025/2026',coordinator);
      assert.equal(transcript.status,200);
      assert.equal(transcript.body[0].grade,'A');
    }
    assert.equal((await get(String(normal._id),advisor)).status,404);
    assert.equal((await get(String(advising._id),advisor)).status,200);
    assert.equal((await get(String(normal._id),advising)).status,403);
    assert.equal((await get(String(advising._id),other)).status,403);
    assert.equal((await get('me',advising)).status,200);
    assert.equal((await get(String(advising._id),null)).status,401);
    assert.equal((await get(String(admin._id),coordinator)).status,404);
    assert.equal((await get(String(new mongoose.Types.ObjectId()),coordinator)).status,404);
    await User.updateOne({_id:coordinator._id},{$set:{isActive:false}});
    assert.equal((await get(String(normal._id),coordinator)).status,401);
  } finally {
    if(server) await new Promise(resolve=>server.close(resolve));
    await mongoose.disconnect();
    await database.stop();
  }
});
