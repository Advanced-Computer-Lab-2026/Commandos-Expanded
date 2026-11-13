import dotenv from 'dotenv';
import mongoose from 'mongoose';
import dns from 'node:dns';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEACHING_PERIODS, isTeachingPeriod } from '../utils/teachingPeriods.js';
import { sharedOfferingCohort, slotsOverlap } from '../utils/offeringConflicts.js';
import { sameOfferingGroup, sameTutorial, tracksAttendTogether } from '../utils/offeringTracks.js';
import { effectiveSlotMajor, slotMajorsOverlap, slotAllowsMajor } from '../utils/slotMajor.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
dns.setServers(['8.8.8.8', '8.8.4.4']);
mongoose.set('autoIndex', false); mongoose.set('autoCreate', false);
const apply = process.argv.includes('--apply');
const allowDayChanges = process.argv.includes('--allow-day-changes');
const rebalanceInstructors = process.argv.includes('--rebalance-placeholder-instructors');
const resolveLabConflicts = process.argv.includes('--resolve-lab-conflicts');
const placeholders = new Set(['S2 QA Evaluation Instructor', 'Evaluation advising roster', 'Test Schedule Instructor']);
const ref = value => String(value?._id ?? value ?? '');
const hash = value => createHash('sha256').update(mongoose.mongo.BSON.serialize({ value })).digest('hex');
const minutes = time => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };
const collections = ['courseOfferings', 'scheduletemplates', 'schedules', 'slotchangerequests'];
const days = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
try {
  assert.notEqual(process.env.NODE_ENV, 'production');
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  const db = mongoose.connection.db; assert.equal(db.databaseName, 'test');
  const before = new Map();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      for (const name of collections) before.set(name, await db.collection(name).find({}, { session }).sort({ _id: 1 }).toArray());
    }, { readConcern: { level: 'snapshot' } });
  } finally { await session.endSession(); }
  const after = new Map([...before].map(([name, rows]) => [name, mongoose.mongo.BSON.deserialize(mongoose.mongo.BSON.serialize({ rows })).rows]));
  const items = after.get('courseOfferings').flatMap(o => o.slots.map(s => ({
    key: ref(s), offering: o, slot: s, original: { ...s }, major: effectiveSlotMajor(s, o.eligibleMajorGroups),
    teaching: ['lecture', 'tutorial'].includes(s.componentType),
    variable: ['lecture', 'tutorial'].includes(s.componentType) || resolveLabConflicts, edges: new Set(),
  })));
  const bySlot = new Map(items.map(s => [s.key, s]));
  assert.equal(bySlot.size, items.length, 'Slot IDs must be globally unique to migrate linked snapshots safely.');
  const coAssigned = new Set();
  const pairKey = (a, b) => [a, b].sort().join(':');
  for (const doc of [...after.get('scheduletemplates'), ...after.get('schedules')]) {
    const slots = doc.assignedSlots || doc.slots || [];
    for (let i = 0; i < slots.length; i++) for (const other of slots.slice(i + 1)) coAssigned.add(pairKey(ref(slots[i].slotId), ref(other.slotId)));
  }
  const cohorts = item => item.offering.eligibleMajorGroups.flatMap(g =>
    (g.major === 'Both' ? ['CS', 'DMET'] : [g.major]).filter(major => slotAllowsMajor(item.slot, major, item.offering.eligibleMajorGroups))
      .map(major => ({ major, semester: g.semester })));
  const shouldSeparate = (a, b) => {
    if (ref(a.offering.term) !== ref(b.offering.term)) return false;
    if (coAssigned.has(pairKey(a.key, b.key))) return true;
    if (a.slot.room && a.slot.room === b.slot.room) return true;
    const changesInstructor = x => rebalanceInstructors && x.variable && placeholders.has(x.original.instructor);
    if (a.slot.instructor && a.slot.instructor === b.slot.instructor && !changesInstructor(a) && !changesInstructor(b)) return true;
    const x = { ...a.slot, major: a.major }, y = { ...b.slot, major: b.major };
    if (!slotMajorsOverlap(x, y) || !sameOfferingGroup(x.groupNumber, y.groupNumber)) return false;
    if (ref(a.offering) === ref(b.offering)) return x.componentType === 'lecture' || y.componentType === 'lecture'
      || sameTutorial(x.tutorialNumber, y.tutorialNumber);
    return Boolean(sharedOfferingCohort(cohorts(a), cohorts(b))) && tracksAttendTogether(x, y);
  };
  let preexistingConflictPairs = 0;
  for (let i = 0; i < items.length; i++) for (const b of items.slice(i + 1)) {
    const a = items[i]; if (!shouldSeparate(a, b)) continue;
    if (slotsOverlap(a.original, b.original)) {
      preexistingConflictPairs++;
      if (!a.variable && !b.variable) continue;
    }
    a.edges.add(b.key); b.edges.add(a.key);
  }
  for (const a of items.filter(a => a.variable)) {
    const periods = a.teaching ? TEACHING_PERIODS : [{ startTime: a.original.startTime, endTime: a.original.endTime }];
    a.domain = (allowDayChanges ? days : [a.original.day]).flatMap(day => periods.map(p => ({ ...p, day }))).filter(p => ![...a.edges].some(key => {
      const other = bySlot.get(key);
      return !other.variable && slotsOverlap({ ...a.slot, ...p }, other.slot);
    })).sort((p, q) => {
      const cost = p => (p.day === a.original.day ? 0 : 10000 + Math.abs(days.indexOf(p.day) - days.indexOf(a.original.day)) * 1000)
        + Math.abs(minutes(p.startTime) - minutes(a.original.startTime)) + Math.abs(minutes(p.endTime) - minutes(a.original.endTime));
      return cost(p) - cost(q);
    });
    // Keep already compliant timings fixed, unless the task explicitly requires changing them later.
    if (!allowDayChanges && a.teaching && isTeachingPeriod(a.original.startTime, a.original.endTime)) a.domain = a.domain.filter(p => p.startTime === a.original.startTime && p.endTime === a.original.endTime);
  }
  const variables = items.filter(a => a.variable), chosen = new Map();
  let searchNodes = 0;
  function available(a) {
    return a.domain.filter(p => ![...a.edges].some(key => chosen.has(key)
      && slotsOverlap({ ...a.slot, ...p }, { ...bySlot.get(key).slot, ...chosen.get(key) })));
  }
  function solve() {
    if (++searchNodes > 500000) throw new Error('Timing search limit reached. No database changes were applied.');
    if (chosen.size === variables.length) return true;
    let selected, options;
    for (const a of variables) if (!chosen.has(a.key)) {
      const current = available(a); if (!current.length) return false;
      if (!selected || current.length < options.length || current.length === options.length && a.edges.size > selected.edges.size) {
        selected = a; options = current;
      }
    }
    for (const p of options) { chosen.set(selected.key, p); if (solve()) return true; chosen.delete(selected.key); }
    return false;
  }
  if (!solve()) {
    const clashesByDay = Object.fromEntries([...new Set(variables.map(a => a.slot.day))].map(day => [day, variables.filter(a => a.slot.day === day && !isTeachingPeriod(a.original.startTime, a.original.endTime)).length]));
    console.log(JSON.stringify({ mode: 'blocked-preview', reason: 'No clash-preserving solution exists with the original days, unchanged labs and already compliant sessions fixed.', invalidSessionsByDay: clashesByDay, preexistingConflictPairs, searchNodes }, null, 2));
    process.exitCode = 2;
  } else {
    for (const a of variables) Object.assign(a.slot, chosen.get(a.key));
    const instructorChanges = [];
    if (rebalanceInstructors) {
      const roster = await db.collection('instructors').find().sort({ _id: 1 }).toArray();
      assert.ok(roster.length, 'The instructor roster is empty.');
      const load = new Map();
      for (const a of variables.filter(a => placeholders.has(a.original.instructor))) {
        const instructor = [...roster].sort((a, b) => (load.get(ref(a)) || 0) - (load.get(ref(b)) || 0)).find(person => {
          const name = person.fullName || person.name;
          return name && !items.some(b => b !== a && ref(b.offering.term) === ref(a.offering.term)
            && b.slot.instructor === name && slotsOverlap(a.slot, b.slot));
        });
        assert.ok(instructor, 'No unoccupied instructor is available for a converted session.');
        a.slot.instructor = instructor.fullName || instructor.name;
        load.set(ref(instructor), (load.get(ref(instructor)) || 0) + 1);
        if (!a.offering.assignedInstructors.some(value => ref(value) === ref(instructor))) a.offering.assignedInstructors.push(instructor._id);
        instructorChanges.push(a.key);
      }
      const rosterNames = new Set(roster.map(person => person.fullName || person.name));
      for (const a of items) assert.ok(rosterNames.has(a.slot.instructor), `Instructor is not in the database roster: ${a.slot.instructor}`);
    }
    const changed = variables.filter(a => a.original.startTime !== a.slot.startTime || a.original.endTime !== a.slot.endTime
      || a.original.day !== a.slot.day || a.original.instructor !== a.slot.instructor);
    const changedKeys = new Set(changed.map(a => a.key));
    const changes = [];
    for (const name of collections) for (const row of after.get(name)) {
      let modified = false;
      if (name === 'courseOfferings') modified = row.slots.some(s => changedKeys.has(ref(s)));
      else if (name === 'slotchangerequests') {
        for (const field of ['currentSlot', 'approvedReplacementSlot']) {
          const key = ref(row[field]?.slotId);
          if (changedKeys.has(key)) { Object.assign(row[field], chosen.get(key)); modified = true; }
        }
      } else {
        for (const slot of row.assignedSlots || row.slots || []) {
          const key = ref(slot.slotId);
          if (changedKeys.has(key)) { Object.assign(slot, chosen.get(key)); modified = true; }
        }
      }
      if (modified) {
        row.updatedAt = new Date(); row.__v = (row.__v || 0) + 1;
        if (name === 'schedules') row.version = (row.version || 0) + 1;
        changes.push({ collection: name, document: row });
      }
    }
    for (const a of items) {
      if (a.teaching) assert.ok(isTeachingPeriod(a.slot.startTime, a.slot.endTime));
      else {
        assert.equal(a.slot.startTime, a.original.startTime, 'Lab start time changed unexpectedly.');
        assert.equal(a.slot.endTime, a.original.endTime, 'Lab end time changed unexpectedly.');
      }
      for (const key of a.edges) assert.ok(!slotsOverlap(a.slot, bySlot.get(key).slot), 'A new timetable/resource conflict was introduced.');
    }
    const remainingLabConflicts = [];
    for (let i = 0; i < items.length; i++) for (const b of items.slice(i + 1)) {
      const a = items[i];
      if (ref(a.offering.term) !== ref(b.offering.term) || !slotsOverlap(a.slot, b.slot)) continue;
      const instructorConflict = a.slot.instructor && a.slot.instructor === b.slot.instructor;
      if (!shouldSeparate(a, b) && !instructorConflict) continue;
      assert.ok(!a.variable && !b.variable, 'A converted lecture/tutorial still conflicts with a course, room or instructor.');
      remainingLabConflicts.push({ firstSlot: a.key, secondSlot: b.key, instructor: instructorConflict ? a.slot.instructor : null,
        sameRoom: Boolean(a.slot.room && a.slot.room === b.slot.room), sameGroup: sameOfferingGroup(a.slot.groupNumber, b.slot.groupNumber) });
    }
    // Every linked snapshot must exactly follow its source offering after the conversion.
    for (const name of ['scheduletemplates', 'schedules']) for (const row of after.get(name)) for (const slot of row.slots || row.assignedSlots || []) {
      if (!changedKeys.has(ref(slot.slotId))) continue;
      const target = bySlot.get(ref(slot.slotId)).slot;
      assert.equal(slot.startTime, target.startTime); assert.equal(slot.endTime, target.endTime);
      assert.equal(slot.day, target.day);
    }
    const summary = { mode: apply ? 'apply' : 'preview', changedSessions: changed.length,
      lecturesTutorials: items.filter(a => a.teaching).length, unchangedLabTimeRanges: items.filter(a => !a.teaching).length,
      labDayChanges: changed.filter(a => !a.teaching && a.slot.day !== a.original.day).length,
      documents: Object.fromEntries(collections.map(name => [name, changes.filter(c => c.collection === name).length])),
      preexistingConflictPairs, newConflictPairs: 0, daysChanged: changed.filter(a => a.original.day !== a.slot.day).length,
      placeholderInstructorAssignmentsReplaced: instructorChanges.length,
      remainingLabOnlyConflicts: remainingLabConflicts,
      timingChanges: changed.map(a => ({ slotId: a.key, course: ref(a.offering.course), day: a.slot.day, type: a.slot.componentType,
        group: a.slot.groupNumber, before: `${a.original.day} ${a.original.startTime}–${a.original.endTime}`, after: `${a.slot.day} ${a.slot.startTime}–${a.slot.endTime}` })) };
    console.log(JSON.stringify(process.argv.includes('--verbose') ? summary : { ...summary, timingChanges: undefined }, null, 2));
    if (apply && changed.length) {
      const backupPath = join(tmpdir(), `commandos-teaching-times-${Date.now()}`); await mkdir(backupPath, { recursive: true });
      const backup = [];
      for (const [name, rows] of before) {
        const filename = Buffer.from(name).toString('hex') + '.bson';
        await writeFile(join(backupPath, filename), mongoose.mongo.BSON.serialize({ rows }));
        backup.push({ collection: name, filename, digest: hash(rows) });
      }
      await writeFile(join(backupPath, 'manifest.json'), JSON.stringify({ backup, summary }, null, 2));
      await mongoose.connection.transaction(async session => {
        for (const [name, rows] of before) {
          const live = await db.collection(name).find({}, { session }).sort({ _id: 1 }).toArray();
          assert.equal(hash(live), hash(rows), `${name} changed concurrently; conversion aborted.`);
        }
        for (const { collection, document } of changes) await db.collection(collection).replaceOne({ _id: document._id }, document, { session });
      });
      for (const name of collections) assert.equal(hash(await db.collection(name).find().sort({ _id: 1 }).toArray()), hash(after.get(name)));
      console.log(JSON.stringify({ committed: true, verified: true, backupPath }));
    }
  }
} finally { await mongoose.disconnect(); }
