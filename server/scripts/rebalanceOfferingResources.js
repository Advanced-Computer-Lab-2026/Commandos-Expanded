import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { loadModels } from './seedSupport.js';
import { auditOfferingResources, planOfferingResourceAssignments } from '../utils/offeringResourcePlan.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
mongoose.set('autoIndex', false); mongoose.set('autoCreate', false);
const args = process.argv.slice(2), apply = args.includes('--apply');
const expectedDatabase = args[args.indexOf('--database') + 1];
if (!args.includes('--database') || !expectedDatabase) throw new Error('Specify --database <name>; add --apply to save the reviewed plan.');
const models = await loadModels();
const { CourseOffering, Instructor, Schedule, ScheduleTemplate, SlotChangeRequest, AcademicTerm } = models;
try {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  assert.equal(mongoose.connection.name, expectedDatabase, 'Configured database differs from --database.');
  const [offerings, instructors, schedules, templates, requests] = await Promise.all([
    CourseOffering.find().sort({ _id: 1 }).lean(), Instructor.find().sort({ _id: 1 }).lean(),
    Schedule.find().lean(), ScheduleTemplate.find().lean(), SlotChangeRequest.find().lean(),
  ]);
  const before = auditOfferingResources(offerings, instructors);
  const plan = planOfferingResourceAssignments(offerings, instructors);
  const previous = new Map(offerings.map(row => [String(row._id), row]));
  const changes = plan.offerings.filter(row => {
    const old = previous.get(String(row._id));
    return JSON.stringify(row.slots) !== JSON.stringify(old.slots)
      || row.assignedInstructors.join(',') !== old.assignedInstructors.map(String).join(',');
  });
  const replacements = new Map(plan.roomChanges.map(change => [change.slotId, change]));
  const snapshotUpdates = (documents, field) => documents.flatMap(document => {
    const patch = {};
    for (const [index, slot] of (document[field] || []).entries()) {
      const change = replacements.get(String(slot.slotId));
      if (change && change.offering === String(slot.courseOffering) && slot.room !== change.room) patch[`${field}.${index}.room`] = change.room;
    }
    return Object.keys(patch).length ? [{ updateOne: { filter: { _id: document._id, [field]: document[field] }, update: { $set: { ...patch, updatedAt: new Date() } } } }] : [];
  });
  const scheduleOps = snapshotUpdates(schedules, 'assignedSlots'), templateOps = snapshotUpdates(templates, 'slots');
  const requestOps = requests.flatMap(request => {
    const patch = {};
    for (const field of ['currentSlot', 'approvedReplacementSlot']) {
      const change = replacements.get(String(request[field]?.slotId));
      if (change && request[field].room !== change.room) patch[`${field}.room`] = change.room;
    }
    return Object.keys(patch).length ? [{ updateOne: { filter: { _id: request._id, updatedAt: request.updatedAt }, update: { $set: { ...patch, updatedAt: new Date() } } } }] : [];
  });
  const report = { database: mongoose.connection.name, applied: apply, before, after: plan.audit,
    instructorsBefore: instructors.length, instructorsAdded: plan.newInstructors.length, instructorsAfter: plan.instructors.length,
    offeringsUpdated: changes.length, roomsReassigned: plan.roomChanges.length,
    scheduleSnapshotsUpdated: scheduleOps.length, templateSnapshotsUpdated: templateOps.length, slotRequestSnapshotsUpdated: requestOps.length };
  if (apply && changes.length) {
    const output = path.resolve('..', 'outputs', `offering-resources-${new Date().toISOString().replace(/[:.]/g, '-')}`);
    await mkdir(output, { recursive: true });
    await writeFile(path.join(output, 'before.json'), mongoose.mongo.BSON.EJSON.stringify({ database: mongoose.connection.name,
      offerings, instructors, schedules, templates, requests }, null, 2));
    await writeFile(path.join(output, 'planned-changes.json'), JSON.stringify({ report, newInstructors: plan.newInstructors, roomChanges: plan.roomChanges }, null, 2));
    report.backupDirectory = output;
    await mongoose.connection.transaction(async session => {
      // Share the term locks used by live offering edits.
      await AcademicTerm.updateMany({ _id: { $in: [...new Set(changes.map(row => String(row.term)))].map(value => new mongoose.Types.ObjectId(value)) } }, { $inc: { __v: 1 } }, { session });
      if (plan.newInstructors.length) await Instructor.insertMany(plan.newInstructors, { session });
      const result = await CourseOffering.collection.bulkWrite(changes.map(row => ({ updateOne: {
        filter: { _id: row._id, updatedAt: previous.get(String(row._id)).updatedAt, slots: previous.get(String(row._id)).slots },
        update: { $set: { slots: row.slots, assignedInstructors: row.assignedInstructors.map(value => new mongoose.Types.ObjectId(value)), updatedAt: new Date() }, $inc: { __v: 1 } },
      } })), { session });
      assert.equal(result.matchedCount, changes.length, 'An offering changed during the repair.');
      for (const [Model, operations] of [[Schedule, scheduleOps], [ScheduleTemplate, templateOps], [SlotChangeRequest, requestOps]]) {
        if (!operations.length) continue;
        // Maintenance changes only room snapshots; do not re-run historic deadlines or alter workflow decisions.
        const result = await Model.collection.bulkWrite(operations, { session });
        assert.equal(result.matchedCount, operations.length, 'A dependent snapshot changed during the repair.');
      }
      const saved = await CourseOffering.find().session(session).lean();
      const staff = await Instructor.find().session(session).lean();
      assert.deepEqual(auditOfferingResources(saved, staff), plan.audit);
      for (const row of saved) {
        const old = previous.get(String(row._id));
        assert.equal(row.slots.length, old.slots.length);
        for (let i = 0; i < row.slots.length; i++) {
          const { room: _r, instructor: _p, ...unchanged } = row.slots[i];
          const { room: _oldR, instructor: _oldP, ...original } = old.slots[i];
          assert.deepEqual(unchanged, original, 'Repair changed slot timing, identity or capacity.');
        }
      }
    });
    await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
  }
  console.log(JSON.stringify(report, null, 2));
} finally { await mongoose.disconnect(); }
