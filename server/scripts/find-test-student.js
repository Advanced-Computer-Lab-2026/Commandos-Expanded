import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { fileURLToPath } from 'node:url';
import User from '../models/User.js';
import Schedule from '../models/Schedule.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });

async function findReadyStudents() {
  let connected = false;
  try {
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not configured in server/.env.');
    await mongoose.connect(process.env.MONGO_URI, {
      autoCreate: false,
      autoIndex: false,
      serverSelectionTimeoutMS: 10000,
    });
    connected = true;

    const students = await User.find({ role: 'Advising Student' })
      .select('_id email studentId')
      .lean();
    if (!students.length) {
      console.log('No advising students found.');
      return;
    }

    const readyStudentIds = await Schedule.distinct('student', {
      student: { $in: students.map(student => student._id) },
      status: 'Ready for Student Review',
    });
    const readyStudentIdSet = new Set(readyStudentIds.map(String));
    const matches = students.filter(student => readyStudentIdSet.has(String(student._id)));

    if (!matches.length) {
      console.log('No advising students have a schedule with status "Ready for Student Review".');
      return;
    }

    console.log('Advising students with a schedule ready for student review:');
    for (const student of matches) {
      console.log(`Email: ${student.email || 'Unavailable'} | Student ID: ${student.studentId || 'Unavailable'}`);
    }
  } finally {
    if (connected) await mongoose.disconnect();
  }
}

findReadyStudents().catch(error => {
  console.error(`Could not find test students: ${error.message}`);
  process.exitCode = 1;
});
