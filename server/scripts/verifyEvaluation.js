import dotenv from 'dotenv';
import mongoose from 'mongoose';
import dns from 'node:dns';
import bcrypt from 'bcryptjs';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { loadModels, DEVELOPMENT_PASSWORD } from './seedSupport.js';
import { withStudentWorkflows } from '../services/studentWorkflow.js';
import { getAcademicHistory } from '../services/academicHistoryService.js';
import { loadMySchedule } from '../services/studentScheduleViewService.js';
import { getStudentDetail } from '../services/studentDetailService.js';
dotenv.config({ quiet: true });
dns.setServers(['8.8.8.8', '8.8.4.4']);
const models = await loadModels();
try {
  await mongoose.connect(process.env.MONGO_URI);
  const users = await models.User.find().sort({ role: 1, fullName: 1 }).lean();
  const schedules = await models.Schedule.find().lean();
  const courses = await models.Course.find().lean();
  const offerings = await models.CourseOffering.find().lean();
  assert.equal(users.length, 47);
  for (const [role, count] of [['Normal Student', 30], ['Advising Student', 10], ['Advisor', 5], ['Coordinator', 1], ['Administrator', 1]]) assert.equal(users.filter(u => u.role === role).length, count);
  assert.equal(courses.filter(c => c.courseType === 'elective').length, 10);
  assert.equal(courses.length, 75);
  const students = await withStudentWorkflows(users.filter(u => u.studentType));
  const advising = students.filter(u => u.role === 'Advising Student');
  for (const [status, count] of [['Draft', 1], ['Ready for Student Review', 1], ['Processed', 1], ['Reopened', 1], ['Not Started', 6]]) assert.equal(advising.filter(u => u.workflowStatus === status).length, count);
  const coordinator = users.find(u => u.role === 'Coordinator');
  for (const u of users) assert.ok(await bcrypt.compare(DEVELOPMENT_PASSWORD, u.password), `Login password: ${u.email}`);
  for (const u of students) {
    const detail = await getStudentDetail(String(u._id));
    assert.equal(detail.workflowStatus, u.workflowStatus);
    if (u.currentSemester > 1) assert.ok(detail.completedCoursesCount > 0);
    else assert.equal(detail.completedCoursesCount, 0);
    const schedule = schedules.find(s => String(s.student) === String(u._id));
    if (schedule) {
      assert.equal(schedule.totalRegisteredHours, schedule.selectedCourses.reduce((sum, c) => sum + c.creditHours, 0));
      const passed = new Set(u.academicResults.filter(r => r.outcome === 'Passed').map(r => r.courseCode));
      for (const record of schedule.selectedCourses) {
        const c = courses.find(c => c.code === record.courseCode);
        assert.ok(c.prerequisiteCodes.every(p => passed.has(p)));
        assert.ok(!passed.has(c.code), 'Completed courses must not be registered again');
      }
    }
    if (u.role === 'Normal Student') { assert.equal(schedule, undefined); assert.equal(u.workflowStatus, null); assert.equal(u.blockingStep, 'Schedule not assigned'); }
    if (['Processed', 'Ready for Student Review'].includes(u.workflowStatus)) assert.ok((await loadMySchedule(u)).schedule);
    if (u.workflowStatus === 'Reopened') await assert.rejects(loadMySchedule(u), { status: 403 });
    if (u.role === 'Advising Student') {
      const history = await getAcademicHistory(String(u._id), coordinator);
      assert.ok(history.remaining.length > 0);
      assert.equal(history.current.reduce((sum, c) => sum + c.creditHours, 0), schedule?.totalRegisteredHours || 0);
    }
  }
  for (const o of offerings) for (const slot of o.slots) {
    const assigned = schedules.filter(s => s.assignedSlots.some(r => String(r.slotId) === String(slot._id))).length;
    assert.equal(slot.assignedStudentCount, assigned);
    assert.equal(slot.remainingCapacity, slot.maxCapacity - assigned);
    const c = courses.find(c => String(c._id) === String(o.course));
    assert.ok(c[`${slot.componentType}Hours`] > 0);
  }
  const summary = { Course: courses.length, User: users.length, CourseOffering: offerings.length, Schedule: schedules.length, ScheduleTemplate: await models.ScheduleTemplate.countDocuments(), Instructor: await models.Instructor.countDocuments() };
  const rows = users.map(u => ({ name: u.fullName, email: u.email, role: u.role, studentId: u.studentId || '', major: u.major || '', semester: u.currentSemester || '',
    advisor: users.find(a => String(a._id) === String(u.assignedAdvisor))?.fullName || '', workflowStatus: u.studentType ? students.find(s => String(s._id) === String(u._id)).workflowStatus : '',
    gpa: u.studentType ? u.gpa : '', completedHours: u.completedCourses.reduce((sum, c) => sum + c.creditHours, 0), registeredHours: schedules.find(s => String(s.student) === String(u._id))?.totalRegisteredHours || 0 }));
  const reportPath = process.argv.find(a => a.startsWith('--report='))?.slice(9);
  if (reportPath) await writeFile(reportPath, JSON.stringify({ applied: true, verified: true, summary, password: DEVELOPMENT_PASSWORD, users: rows }, null, 2));
  console.log(JSON.stringify({ verified: true, summary, users: rows }));
} finally { await mongoose.disconnect(); }
