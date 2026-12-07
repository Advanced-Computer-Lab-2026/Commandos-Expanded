import advisingChatRoutes from '../../routes/advisingChatRoutes.js';
import { ChatMessage, ChatThread, ChatTyping } from '../../models/AdvisingChat.js';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryReplSet, MongoMemoryServer } from 'mongodb-memory-server';
import advisorManagementRoutes from '../../routes/advisorManagementRoutes.js';
import advisorStudentDirectoryRoutes from '../../routes/advisorStudentDirectoryRoutes.js';
import studentDetailRoutes from '../../routes/studentDetailRoutes.js';
import userRoutes from '../../routes/userRoutes.js';
import academicHistoryRoutes from '../../routes/academicHistoryRoutes.js';
import termReplicationRoutes from '../../routes/termReplicationRoutes.js';
import User from '../../models/User.js';
import Schedule from '../../models/Schedule.js';
import AcademicTerm from '../../models/AcademicTerm.js';
import notificationRoutes from '../../routes/notification.routes.js';
import Notification from '../../models/Notification.js';
import ActivityLog from '../../models/ActivityLog.js';
import Course from '../../models/Course.js';
import CourseDropRequest from '../../models/CourseDropRequest.js';
import CourseOffering from '../../models/CourseOffering.js';
import advisingRoutes from '../../routes/advisingRoutes.js';

process.env.JWT_SECRET = 'test-secret';
process.env.SMTP_USER = 'test'; // real transport is created but every test mocks sendMail, so nothing is sent

/* Boots the advisor + student-detail routers against an in-memory MongoDB, mirroring server.js. */
export async function startTestApp({ replicaSet = false } = {}) {
  const mongod = replicaSet
    ? await MongoMemoryReplSet.create({ replSet: { count: 1 } })
    : await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all([User.init(), Schedule.init(), Course.init(), CourseOffering.init(), CourseDropRequest.init(), Notification.init(), ActivityLog.init(), ChatMessage.init(), ChatThread.init(), ChatTyping.init()]); // initialize before transactional writes

  const app = express();
  app.use(express.json());
  app.use('/api/student-details', studentDetailRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/academic-history', academicHistoryRoutes);
  app.use('/api/term-replication', termReplicationRoutes);
  app.use('/api/advising-chat', advisingChatRoutes);
  app.use('/api/advisors', advisorManagementRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/advisor-students', advisorStudentDirectoryRoutes);
  app.use('/api/advising', advisingRoutes);
  app.use((err, req, res, next) => {
    const status = err.status || 500;
    if (status === 500) console.error(err);
    res.status(status).json({ message: status === 500 ? 'Internal server error' : err.message });
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://localhost:${server.address().port}/api`;

  const call = async (method, path, user, body) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(user ? { Authorization: `Bearer ${jwt.sign({ id: user._id }, process.env.JWT_SECRET)}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };

  const stop = async () => {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    await mongod.stop();
  };

  return { base, call, stop };
}

const makeUser = (fields) => User.create({ password: 'hashed-in-real-life', ...fields });

/* Wipes the database and seeds one of each role involved in the advisor workflow. */
export async function seed() {
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));

  const [coord, admin, alice, bob, sara, nour] = await Promise.all([
    makeUser({ fullName: 'Cora Coordinator', email: 'cora@guc.edu.eg', role: 'Coordinator' }),
    makeUser({ fullName: 'Adam Admin', email: 'adam@guc.edu.eg', role: 'Administrator' }),
    makeUser({ fullName: 'Alice Advisor', email: 'alice@guc.edu.eg', role: 'Advisor', isAdvisingActive: false }),
    makeUser({ fullName: 'Bob Advisor', email: 'bob@guc.edu.eg', role: 'Advisor', isAdvisingActive: false }),
    makeUser({
      fullName: 'Sara Student',
      email: 'sara@student.guc.edu.eg',
      role: 'Advising Student',
      studentType: 'Advising Student',
      studentId: '64-12345',
      major: 'CS',
      currentSemester: 7,
    }),
    makeUser({
      fullName: 'Nour Normal',
      email: 'nour@student.guc.edu.eg',
      role: 'Normal Student',
      studentType: 'Normal Student',
      studentId: '64-54321',
    }),
  ]);

  const now = Date.now();
  const day = 86400000;
  const year = new Date(now).getUTCFullYear();
  const term = await AcademicTerm.create({
    name: 'Coordinator workflow test term',
    academicYear: `${year}/${year + 1}`,
    season: 'Winter',
    termStartDate: new Date(now - day),
    termEndDate: new Date(now + 60 * day),
    teachingStartDate: new Date(now),
    teachingEndDate: new Date(now + 59 * day),
    advisingDeadline: new Date(now + 30 * day),
    normalStudentSwapDeadline: new Date(now + 30 * day),
  });
  const schedule = await Schedule.create({
    student: sara._id,
    term: term._id,
    scheduleType: 'Advising',
    allowedCreditHours: 34,
    version: 3,
  });

  return { coord, admin, alice, bob, sara, nour, schedule, makeUser };
}
