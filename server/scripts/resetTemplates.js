import dotenv from 'dotenv';
import mongoose from 'mongoose';
import dns from 'node:dns';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadModels } from './seedSupport.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
const apply = process.argv.includes('--apply');
const backupPath = process.argv.find(a => a.startsWith('--backup='))?.slice(9);
const same = (a, b) => String(a) === String(b);
const now = new Date();
try {
  if (process.env.NODE_ENV === 'production') throw new Error('Test reset is disabled in production.');
  dns.setServers(['8.8.8.8', '8.8.4.4']);
  const models = await loadModels();
  await mongoose.connect(process.env.MONGO_URI, { autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 10000 });
  if (mongoose.connection.name !== 'test') throw new Error('Only the test database is supported.');
  const snapshot = {};
  for (const name of ['users', 'instructors', 'scheduletemplates', 'schedules', 'slotchangerequests', 'swaprequests', 'courseOfferings', 'courseofferings']) {
    snapshot[name] = await mongoose.connection.db.collection(name).find().toArray();
  }
  const templates = snapshot.scheduletemplates;
  const removedSchedules = snapshot.schedules.filter(s => templates.some(t => same(t._id, s.sourceTemplate) || (!s.sourceTemplate && s.scheduleType === 'Standard' && same(t.term, s.term) && t.studyGroup === s.studyGroup)));
  const affectedUsers = snapshot.users.filter(u => removedSchedules.some(s => same(s.student, u._id)) || (['Normal Student', 'Advising Student'].includes(u.role) && templates.some(t => t.studyGroup === u.studyGroup && t.major === u.major && t.semester === u.currentSemester)));
  const instructors = [...snapshot.instructors];
  const names = ['Dr. Ahmed Hassan', 'Dr. Mona Adel', 'Dr. Karim Fawzy', 'Dr. Laila Mostafa', 'Dr. Omar Khalil', 'Dr. Salma Ibrahim', 'Dr. Hany Nabil', 'Dr. Nour Sherif'];
  const newInstructors = names.map((fullName, index) => {
    const email = `test.instructor${index + 1}@guc.edu.eg`;
    const existing = instructors.find(i => i.email === email);
    if (existing) return existing;
    const record = { _id: new mongoose.Types.ObjectId(createHash('sha256').update(email).digest('hex').slice(0, 24)), fullName, name: fullName, email, role: index % 2 ? 'Instructor' : 'Lecturer', createdAt: now, updatedAt: now };
    instructors.push(record);
    return record;
  });
  for (const record of newInstructors) await new models.Instructor(record).validate();
  const offerings = [...snapshot.courseOfferings];
  const migrated = [];
  for (const legacy of snapshot.courseofferings) {
    if (offerings.some(o => same(o.course, legacy.course) && same(o.term, legacy.term))) continue;
    offerings.push(legacy); migrated.push(legacy);
  }
  const remainingSchedules = snapshot.schedules.filter(s => !removedSchedules.some(r => same(r._id, s._id)));
  for (const [index, offering] of offerings.entries()) {
    offering.assignedInstructors = [instructors[index % instructors.length]._id, instructors[(index + 1) % instructors.length]._id];
    for (const [slotIndex, slot] of (offering.slots || []).entries()) {
      const count = remainingSchedules.filter(s => s.status === 'Processed' && s.assignedSlots?.some(a => same(a.courseOffering, offering._id) && same(a.slotId, slot._id))).length;
      if (count > slot.maxCapacity) throw new Error('Remaining schedules exceed capacity.');
      slot.assignedStudentCount = count; slot.remainingCapacity = slot.maxCapacity - count;
      slot.instructor = instructors[(index + slotIndex) % instructors.length].fullName;
    }
    offering.updatedAt = now;
    await new models.CourseOffering(offering).validate();
  }
  console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry run', templatesToRemove: templates.length, templateSchedulesToRemove: removedSchedules.length, studentsToUnassign: affectedUsers.length, newInstructors: newInstructors.filter(i => !snapshot.instructors.some(s => same(s._id, i._id))).length, totalInstructors: instructors.length, offeringsAvailable: offerings.length, legacyOfferingsToMigrate: migrated.length }));
  if (apply) {
    if (!backupPath) throw new Error('--backup is required.');
    await writeFile(backupPath, mongoose.mongo.BSON.EJSON.stringify({ database: 'test', createdAt: now, collections: snapshot }, { relaxed: false }));
    await mongoose.connection.transaction(async session => {
      const collection = name => mongoose.connection.db.collection(name);
      for (const i of newInstructors) await collection('instructors').updateOne({ _id: i._id }, { $setOnInsert: i }, { upsert: true, session });
      const ids = removedSchedules.map(s => s._id);
      await collection('slotchangerequests').deleteMany({ schedule: { $in: ids } }, { session });
      await collection('swaprequests').deleteMany({ requesterSchedule: { $in: ids } }, { session });
      await collection('schedules').deleteMany({ _id: { $in: ids } }, { session });
      await collection('scheduletemplates').deleteMany({ _id: { $in: templates.map(t => t._id) } }, { session });
      for (const user of affectedUsers) await collection('users').updateOne({ _id: user._id }, {
        $unset: { studyGroup: '' }, $set: { workflowStatus: 'Not Started', blockingStep: user.role === 'Normal Student' ? 'Awaiting group assignment' : 'None', updatedAt: now },
      }, { session });
      for (const offering of offerings) {
        const { _id, ...fields } = offering;
        await collection('courseOfferings').updateOne({ _id }, { $set: fields }, { upsert: true, session });
      }
      // Previously populated offerings used an older collection name; migrate them to the collection used by Requirements 22–26.
      await collection('courseofferings').deleteMany({ _id: { $in: migrated.map(o => o._id) } }, { session });
      const usersAfter = await collection('users').find({}, { session }).toArray();
      for (const original of snapshot.users) {
        const actual = usersAfter.find(u => same(u._id, original._id));
        const expected = { ...original };
        if (affectedUsers.some(u => same(u._id, original._id))) {
          delete expected.studyGroup; expected.workflowStatus = 'Not Started'; expected.blockingStep = original.role === 'Normal Student' ? 'Awaiting group assignment' : 'None'; expected.updatedAt = now;
        }
        // Object key ordering can change after updates; compare individual BSON field values instead.
        if (!actual || Object.keys(actual).length !== Object.keys(expected).length || Object.keys(expected).some(key => mongoose.mongo.BSON.EJSON.stringify(actual[key]) !== mongoose.mongo.BSON.EJSON.stringify(expected[key]))) throw new Error('Unexpected change to a User document; rolling back.');
      }
    });
    if (await models.ScheduleTemplate.countDocuments() !== 0) throw new Error('Templates remain after reset.');
    if (await models.Schedule.countDocuments({ sourceTemplate: { $in: templates.map(t => t._id) } })) throw new Error('Template assignments remain.');
    console.log('Completed: no templates or template assignments remain; user identities and other fields preserved.');
    console.log('Instructors:', (await models.Instructor.find().select('fullName email').lean()).map(i => `${i.fullName}: ${i.email}`).join('; '));
  }
} catch (error) { console.error('Reset failed:', error.message); process.exitCode = 1; }
finally { await mongoose.disconnect(); }
