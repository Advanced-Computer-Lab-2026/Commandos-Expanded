import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import slotChangeAdjudicationRoutes from '../../routes/slotChangeAdjudicationRoutes.js';
import AcademicTerm from '../../models/AcademicTerm.js';
import Course from '../../models/Course.js';
import CourseOffering from '../../models/CourseOffering.js';
import Schedule from '../../models/Schedule.js';
import SlotChangeRequest from '../../models/SlotChangeRequest.js';
import User from '../../models/User.js';
import Notification from '../../models/Notification.js';

process.env.JWT_SECRET = 'test-secret';

/* Boots only the slot-change adjudication router. A replica set is used because approval runs in a transaction. */
export async function startSlotChangeApp() {
  const mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongod.getUri());
  await Promise.all([User.init(), Schedule.init(), CourseOffering.init(), Course.init(), Notification.init()]);

  const app = express();
  app.use(express.json());
  app.use('/api/slot-change-adjudication', slotChangeAdjudicationRoutes);
  app.use((err, req, res, next) => {
    const status = err.status || 500;
    if (status === 500) console.error(err);
    res.status(status).json({ message: status === 500 ? 'Internal server error' : err.message });
  });
  const server = await new Promise(resolve => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://localhost:${server.address().port}/api/slot-change-adjudication`;

  const call = async (method, path, user, body) => {
    const response = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${jwt.sign({ id: user._id }, process.env.JWT_SECRET)}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, body: await response.json().catch(() => ({})) };
  };
  const stop = async () => {
    await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
    await mongod.stop();
  };
  return { call, stop };
}

const user = fields => User.create({ password: 'hashed-in-real-life', ...fields });
const assignedFrom = (offering, slot) => ({
  course: offering.course, courseOffering: offering._id, slotId: slot._id, componentType: slot.componentType, major: slot.major,
  groupNumber: slot.groupNumber, tutorialNumber: slot.tutorialNumber, day: slot.day, startTime: slot.startTime,
  endTime: slot.endTime, room: slot.room,
});
const snapshot = slot => ({ slotId: slot.slotId, day: slot.day, startTime: slot.startTime, endTime: slot.endTime, room: slot.room, groupNumber: slot.groupNumber });

/*
 * Scenario used by every adjudication test:
 *   CSEN 301 tutorials: T1 (3 of 4 seats taken), T2 (1 of 2), T3 (empty, clashes with MATH 203 on Wednesday), T4 (full).
 *   Students s1, s2 belong to advisor A and sit in T1; s3 belongs to advisor B and sits in T2; s4 has no advisor (T1).
 *   Every student has a Ready for Student Review schedule (version 2) and one Pending request to change the tutorial.
 */
export async function seedSlotChange() {
  await Promise.all(Object.values(mongoose.connection.collections).map(collection => collection.deleteMany({})));
  const day = 24 * 60 * 60 * 1000, now = Date.now();
  const term = await AcademicTerm.create({
    name: 'Adjudication test term', academicYear: '2026/2027', season: 'Winter', isCurrent: true,
    termStartDate: new Date(now - day), termEndDate: new Date(now + 90 * day), teachingStartDate: new Date(now),
    teachingEndDate: new Date(now + 89 * day), advisingDeadline: new Date(now + 30 * day), normalStudentSwapDeadline: new Date(now + 30 * day),
  });
  const [coord, admin, advisorA, advisorB] = await Promise.all([
    user({ fullName: 'Cora Coordinator', email: 'cora@guc.edu.eg', role: 'Coordinator' }),
    user({ fullName: 'Adam Admin', email: 'adam@guc.edu.eg', role: 'Administrator' }),
    user({ fullName: 'Alice Advisor', email: 'alice@guc.edu.eg', role: 'Advisor', isAdvisingActive: true }),
    user({ fullName: 'Bob Advisor', email: 'bob@guc.edu.eg', role: 'Advisor', isAdvisingActive: true }),
  ]);
  const csen = await Course.create({ code: 'CSEN 301', name: 'Data Structures', creditHours: 6, totalHours: 6, lectureHours: 2, tutorialHours: 2, labHours: 2, courseType: 'core', offeringSeason: 'Winter' });
  const math = await Course.create({ code: 'MATH 203', name: 'Mathematics', creditHours: 4, totalHours: 4, lectureHours: 2, courseType: 'core', offeringSeason: 'Winter' });
  const slot = (componentType, groupNumber, tutorialNumber, dayName, startTime, endTime, room, maxCapacity, assignedStudentCount = 0) => ({
    componentType, major: 'Both', groupNumber, tutorialNumber, day: dayName, startTime, endTime, room, maxCapacity,
    assignedStudentCount, remainingCapacity: maxCapacity - assignedStudentCount, instructor: '',
  });
  const csenOffering = await CourseOffering.create({
    course: csen._id, term: term._id, academicYear: '2026/2027', season: 'Winter', isPublished: true,
    eligibleMajorGroups: [{ major: 'Both', semester: 5 }],
    slots: [
      slot('lecture', '1', undefined, 'Sunday', '08:30', '10:00', 'A101', 50, 4),
      slot('tutorial', '1', 'T1', 'Monday', '10:00', '11:30', 'B201', 4, 3),
      slot('tutorial', '1', 'T2', 'Tuesday', '10:00', '11:30', 'B202', 2, 1),
      slot('tutorial', '1', 'T3', 'Wednesday', '08:30', '10:00', 'B203', 5, 0),
      slot('tutorial', '1', 'T4', 'Thursday', '10:00', '11:30', 'B204', 1, 1),
    ],
  });
  const mathOffering = await CourseOffering.create({
    course: math._id, term: term._id, academicYear: '2026/2027', season: 'Winter', isPublished: true,
    eligibleMajorGroups: [{ major: 'Both', semester: 5 }],
    slots: [slot('lecture', '1', undefined, 'Wednesday', '08:30', '10:00', 'C301', 50, 4)],
  });
  const tutorial = number => csenOffering.slots.find(item => item.tutorialNumber === number);
  const lecture = csenOffering.slots.find(item => item.componentType === 'lecture');
  const mathLecture = mathOffering.slots[0];

  const mkStudent = async (name, studentId, advisor, tutorialNumber) => {
    const student = await user({
      fullName: name, email: `${name.split(' ')[0].toLowerCase()}@student.guc.edu.eg`, role: 'Advising Student',
      studentType: 'Advising Student', studentId, major: 'CS', currentSemester: 5, assignedAdvisor: advisor?._id ?? null,
    });
    const assigned = [assignedFrom(csenOffering, lecture), assignedFrom(csenOffering, tutorial(tutorialNumber)), assignedFrom(mathOffering, mathLecture)];
    const schedule = await Schedule.create({
      student: student._id, term: term._id, scheduleType: 'Advising', status: 'Ready for Student Review', version: 2,
      selectedCourses: [
        { course: csen._id, courseCode: csen.code, courseName: csen.name, creditHours: 6, isMandatory: true },
        { course: math._id, courseCode: math.code, courseName: math.name, creditHours: 4, isMandatory: true },
      ],
      assignedSlots: assigned, totalRegisteredHours: 10, allowedCreditHours: 34, remainingCreditHours: 24,
    });
    const current = schedule.assignedSlots.find(item => item.componentType === 'tutorial');
    const request = await SlotChangeRequest.create({
      student: student._id, advisor: advisor?._id, term: term._id, schedule: schedule._id, course: csen._id,
      componentType: 'tutorial', currentSlot: snapshot(current), preferenceNote: `Prefer a different day (${name})`, status: 'Pending',
    });
    return { student, schedule, request };
  };
  const s1 = await mkStudent('Sara Student', '64-10001', advisorA, 'T1');
  const s2 = await mkStudent('Salma Student', '64-10002', advisorA, 'T1');
  const s3 = await mkStudent('Tarek Student', '64-10003', advisorB, 'T2');
  const s4 = await mkStudent('Nada Student', '64-10004', null, 'T1');
  const normal = await user({ fullName: 'Nour Normal', email: 'nour@student.guc.edu.eg', role: 'Normal Student', studentType: 'Normal Student', studentId: '64-20001', major: 'CS' });

  return { term, coord, admin, advisorA, advisorB, csen, math, csenOffering, mathOffering, tutorial, lecture, mathLecture, s1, s2, s3, s4, normal };
}
