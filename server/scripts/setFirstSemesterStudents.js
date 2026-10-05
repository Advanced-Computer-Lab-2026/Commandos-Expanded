import dotenv from 'dotenv';
import mongoose from 'mongoose';
import dns from 'node:dns';
import { fileURLToPath } from 'node:url';
import User from '../models/User.js';
import Schedule from '../models/Schedule.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
const emails = ['dev.amira.hassan@student.guc.edu.eg', 'dev.youssef.nader@student.guc.edu.eg', 'dev.maya.saleh@student.guc.edu.eg', 'dev.omar.yassin@student.guc.edu.eg'];
try {
  if (process.env.NODE_ENV === 'production') throw new Error('This script is for test accounts only.');
  dns.setServers(['8.8.8.8', '8.8.4.4']);
  await mongoose.connect(process.env.MONGO_URI, { autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 10000 });
  if (mongoose.connection.name !== 'test') throw new Error('Only the test database is supported.');
  await mongoose.connection.transaction(async session => {
    const users = await User.collection.find({ email: { $in: emails } }, { session }).toArray();
    if (users.length !== emails.length || users.some(u => !['Normal Student', 'Advising Student'].includes(u.role))) throw new Error('Expected four existing student accounts.');
    if (await Schedule.exists({ student: { $in: users.map(u => u._id) } }).session(session)) throw new Error('A selected student has a schedule; cannot change their cohort without reviewing it.');
    await User.updateMany({ _id: { $in: users.map(u => u._id) } }, { $set: { currentSemester: 1 } }, { session, runValidators: true });
    for (const before of users) {
      const after = await User.collection.findOne({ _id: before._id }, { session });
      if (after.currentSemester !== 1 || Object.keys(before).some(key => !['currentSemester', 'updatedAt'].includes(key) && mongoose.mongo.BSON.EJSON.stringify(before[key]) !== mongoose.mongo.BSON.EJSON.stringify(after[key]))) throw new Error('Unexpected account change; rolling back.');
    }
  });
  console.table(await User.find({ email: { $in: emails } }).select('fullName email role major currentSemester -_id').lean());
  console.log('Verified: only semester and update timestamps changed; passwords, IDs, majors and advisors preserved.');
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally { await mongoose.disconnect(); }
