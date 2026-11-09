import dotenv from 'dotenv';
import mongoose from 'mongoose';
import dns from 'node:dns';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadModels } from './seedSupport.js';
import { workflowFor } from '../services/studentWorkflow.js';
import { loadMySchedule } from '../services/studentScheduleViewService.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
dns.setServers(['8.8.8.8', '8.8.4.4']);
const apply = process.argv.includes('--apply');
const backup = process.argv.find(a => a.startsWith('--backup='))?.slice(9);
const m = await loadModels();
try {
  await mongoose.connect(process.env.MONGO_URI);
  assert.equal(mongoose.connection.name, 'test');
  const users = await m.User.find().lean();
  const normalIds = users.filter(u => u.role === 'Normal Student').map(u => u._id);
  const fares = users.find(u => u.fullName === 'Fares Hussein' && u.role === 'Advising Student');
  const basel = users.find(u => u.fullName === 'Basel Nasser' && u.role === 'Advising Student');
  const staff = users.find(u => u.role === 'Coordinator');
  assert.ok(fares && basel && staff);
  const schedules = await m.Schedule.find().lean();
  const fs = schedules.find(s => String(s.student) === String(fares._id));
  const bs = schedules.find(s => String(s.student) === String(basel._id));
  assert.ok(fs && bs && fs.selectedCourses.length && bs.selectedCourses.length);
  const collections = await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray();
  const names = new Set([m.ScheduleTemplate.collection.name, m.CourseOffering.collection.name,
    ...collections.map(c => c.name).filter(n => /^(scheduletemplates|courseofferings)$/i.test(n))]);
  const snapshot = { users, schedules, collections: {}, swaps: await m.SwapRequest.find().lean(), slotChanges: await m.SlotChangeRequest.find().lean() };
  for (const name of names) snapshot.collections[name] = await mongoose.connection.db.collection(name).find().toArray();
  console.log(JSON.stringify({ apply, normalStudents: normalIds.length, normalSchedules: schedules.filter(s => normalIds.some(id => String(id) === String(s.student))).length,
    deleteCollections: Object.fromEntries(Object.entries(snapshot.collections).map(([n, docs]) => [n, docs.length])), processed: fares.fullName, reopened: basel.fullName }));
  if (apply) {
    assert.ok(backup, 'A backup path is required');
    await writeFile(backup, mongoose.mongo.BSON.EJSON.stringify(snapshot, { relaxed: false }), { flag: 'wx' });
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        for (const name of names) {
          assert.equal(await mongoose.connection.db.collection(name).countDocuments({}, { session }), snapshot.collections[name].length, 'Collection changed since backup');
          await mongoose.connection.db.collection(name).deleteMany({}, { session });
        }
        await m.Schedule.collection.deleteMany({ student: { $in: normalIds } }, { session });
        await m.SwapRequest.collection.deleteMany({ $or: [{ requesterStudent: { $in: normalIds } }, { responderStudent: { $in: normalIds } }] }, { session });
        await m.SlotChangeRequest.collection.deleteMany({ student: { $in: normalIds } }, { session });
        await m.User.collection.updateMany({ _id: { $in: normalIds } }, { $unset: { workflowStatus: '', studyGroup: '' }, $set: { blockingStep: 'Schedule not assigned', updatedAt: new Date() } }, { session });
        await m.Schedule.collection.updateMany({ sourceTemplate: { $ne: null } }, { $set: { sourceTemplate: null } }, { session });
        for (const [u, s, status] of [[fares, fs, 'Processed'], [basel, bs, 'Reopened']]) {
          const now = new Date();
          const update = { status, processedAt: s.processedAt || now, processedBy: s.processedBy || staff._id, updatedAt: now,
            reopeningReason: status === 'Reopened' ? 'Evaluation scenario: reopened for advisor revision.' : null, version: (s.version || 1) + 1 };
          assert.equal((await m.Schedule.collection.updateOne({ _id: s._id, updatedAt: s.updatedAt }, { $set: update }, { session })).matchedCount, 1);
          assert.equal((await m.User.collection.updateOne({ _id: u._id, updatedAt: u.updatedAt }, { $set: { workflowStatus: status, blockingStep: status === 'Reopened' ? 'Schedule incomplete' : null, updatedAt: now } }, { session })).matchedCount, 1);
          await m.ActivityLog.create([{ student: u._id, studentId: u.studentId, action: status === 'Processed' ? 'Schedule Processed' : 'Schedule Reopened',
            scheduleVersion: update.version, staffMember: staff._id, staffFullName: staff.fullName, staffEmail: staff.email, staffRole: staff.role,
            reopeningReason: update.reopeningReason, metadata: { evaluationReset: true } }], { session });
        }
      });
    } finally { await session.endSession(); }
    for (const name of names) assert.equal(await mongoose.connection.db.collection(name).countDocuments(), 0);
    assert.equal(await m.Schedule.countDocuments({ student: { $in: normalIds } }), 0);
    for (const u of await m.User.find({ role: 'Normal Student' }).lean()) {
      assert.equal(u.workflowStatus, undefined);
      assert.equal(u.blockingStep, 'Schedule not assigned');
      assert.equal(workflowFor(u).workflowStatus, null);
    }
    const processed = await m.User.findById(fares._id).lean();
    const reopened = await m.User.findById(basel._id).lean();
    assert.equal((await loadMySchedule(processed)).schedule.status, 'Processed');
    await assert.rejects(loadMySchedule(reopened), { status: 403 });
    // Grades, completed courses and wallet data must survive the reset unchanged.
    for (const before of users) {
      const after = await m.User.findById(before._id).lean();
      for (const field of ['academicResults', 'completedCourses', 'failedCourses', 'unattendedCourses', 'walletBalance', 'password']) assert.deepEqual(after[field], before[field]);
    }
    console.log(JSON.stringify({ verified: true, remainingSchedules: await m.Schedule.countDocuments(), processed: processed.fullName, reopened: reopened.fullName }));
  }
} finally { await mongoose.disconnect(); }
