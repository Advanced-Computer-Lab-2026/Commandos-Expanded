import dotenv from 'dotenv';
dotenv.config();
import connectDB from './config/db.js';
import mongoose from 'mongoose';
import CourseOffering from './models/CourseOffering.js';

async function test() {
  await connectDB();
  
  // mock some data
  const payload = {
    course: new mongoose.Types.ObjectId(),
    term: new mongoose.Types.ObjectId(),
    academicYear: '2026-2027',
    season: 'Winter',
    assignedInstructors: ['John Doe'],
    isPublished: true,
    slots: [{
      componentType: 'lecture',
      groupNumber: '1',
      day: 'Monday',
      startTime: '08:15',
      endTime: '09:45',
      room: 'C3.1',
      instructor: 'John Doe',
      maxCapacity: 50,
      assignedStudentCount: 0,
      remainingCapacity: 50
    }]
  };
  
  try {
    const newOffering = new CourseOffering(payload);
    await newOffering.validate();
    console.log('Validation successful!');
  } catch (err) {
    console.error('Validation error:', err.message);
  }
  process.exit(0);
}
test();
