import dotenv from 'dotenv';
import mongoose from 'mongoose';
import dns from 'node:dns';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadModels } from './seedSupport.js';
import { getMandatoryCandidates } from '../services/advisingService.js';
import { getAcademicHistory } from '../services/academicHistoryService.js';
import { getMyWallet } from '../services/financialService.js';
dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
dns.setServers(['8.8.8.8', '8.8.4.4']);
const apply = process.argv.includes('--apply');
const output = process.argv.find(a => a.startsWith('--output='))?.slice(9);
const keyId = key => new mongoose.Types.ObjectId(createHash('sha256').update(`evaluation-results-wallet-v1:${key}`).digest('hex').slice(0, 24));
const m = await loadModels();
try {
  await mongoose.connect(process.env.MONGO_URI);
  assert.equal(mongoose.connection.name, 'test');
  const users = await m.User.find().lean(), courses = await m.Course.find().lean();
  const students = users.filter(u => u.role === 'Advising Student');
  assert.equal(students.length, 10);
  const coordinator = users.find(u => u.role === 'Coordinator');
  const term = await m.AcademicTerm.findOne({ isCurrent: true }).lean();
  const schedules = await m.Schedule.find().lean();
  const offeringBefore = await m.CourseOffering.find().lean();

  // Edit validated Mongoose documents while retaining the original records for backup.
  const editableOfferings = await m.CourseOffering.find();
  const courseByCode = new Map(courses.map(c => [c.code, c]));
  const changes = [], requests = [], records = [];
  for (const spec of [
    { name: 'Ali Hatem', failed: 'EDPT 201', unattended: 'CHEMP 102', removed: ['PHYSP 301', 'CPS 402'] },
    { name: 'Basel Nasser', failed: 'CSEN 301', unattended: 'ELCT 301', removed: ['CSEN 503', 'CSEN 501', 'DMET 501'] },
  ]) {
    const u = students.find(u => u.fullName === spec.name);
    const original = schedules.find(s => String(s.student) === String(u._id));
    assert.equal(original.status, 'Draft', 'Only the chosen Draft schedules may be modified');
    const doc = new m.Schedule(original);
    const retakes = [spec.failed, spec.unattended].map(code => courseByCode.get(code));
    assert.ok(retakes.every(Boolean));
    const outcomes = new Map([[spec.failed, ['F', 'Failed']], [spec.unattended, ['U', 'Unattended']]]);
    const academicResults = u.academicResults.map(r => outcomes.has(r.courseCode) ? { ...r, grade: outcomes.get(r.courseCode)[0], outcome: outcomes.get(r.courseCode)[1] } : r);
    for (const code of outcomes.keys()) assert.ok(academicResults.some(r => r.courseCode === code), `Missing past result: ${code}`);
    const completedCourses = u.completedCourses.filter(r => !outcomes.has(r.courseCode));
    const idsToRemove = doc.selectedCourses.filter(c => spec.removed.includes(c.courseCode)).map(c => String(c.course));
    const removedSlots = doc.assignedSlots.filter(s => idsToRemove.includes(String(s.course)));
    for (const s of removedSlots) {
      const slot = editableOfferings.find(o => String(o._id) === String(s.courseOffering)).slots.id(s.slotId);
      slot.assignedStudentCount--; slot.remainingCapacity++;
    }
    doc.selectedCourses = doc.selectedCourses.filter(c => !spec.removed.includes(c.courseCode));
    doc.assignedSlots = doc.assignedSlots.filter(s => !idsToRemove.includes(String(s.course)));
    const timeRanges = [['08:30', '10:00'], ['10:15', '11:45'], ['12:00', '13:30'], ['13:45', '15:15'], ['15:30', '17:00'], ['17:15', '18:45']];
    let position = 0;
    for (const c of retakes) {
      const o = editableOfferings.find(o => String(o.course) === String(c._id) && String(o.term) === String(term._id));
      assert.ok(o?.isPublished, `Missing published retake offering: ${c.code}`);
      if (!o.eligibleMajorGroups.some(g => g.major === u.major && g.semester === u.currentSemester)) o.eligibleMajorGroups.push({ major: u.major, semester: u.currentSemester });
      doc.selectedCourses.push({ course: c._id, courseCode: c.code, courseName: c.name, creditHours: c.creditHours, isMandatory: true });
      for (const componentType of ['lecture', 'tutorial', 'lab'].filter(type => c[`${type}Hours`] > 0)) {
        const [startTime, endTime] = timeRanges[position++];
        const slot = { _id: keyId(`${u.studentId}:${c.code}:${componentType}`), major: u.major, componentType, groupNumber: `RETAKE-${u.studentId}`,
          day: 'Monday', startTime, endTime, room: `Retake-${u.studentId}-${position}`, maxCapacity: 20, assignedStudentCount: 1, remainingCapacity: 19 };
        o.slots.push(slot);
        doc.assignedSlots.push({ course: c._id, courseOffering: o._id, slotId: slot._id, componentType, groupNumber: slot.groupNumber, day: slot.day, startTime, endTime, room: slot.room });
      }
    }
    doc.totalRegisteredHours = doc.selectedCourses.reduce((sum, c) => sum + c.creditHours, 0);
    doc.remainingCreditHours = doc.allowedCreditHours - doc.totalRegisteredHours;
    assert.ok(doc.remainingCreditHours >= 0);
    const passed = new Set(completedCourses.map(r => r.courseCode));
    for (const c of doc.selectedCourses) assert.ok(courseByCode.get(c.courseCode).prerequisiteCodes.every(p => passed.has(p)), `Unmet prerequisite for ${c.courseCode}`);
    assert.ok(!doc.assignedSlots.some((s, i) => doc.assignedSlots.slice(i + 1).some(t => s.day === t.day && s.startTime < t.endTime && t.startTime < s.endTime)));
    const gradePoints = { B: 2, D: 4, F: 5, U: 5 };
    const gpa = Math.round(academicResults.reduce((sum, r) => sum + gradePoints[r.grade] * r.creditHours, 0) / academicResults.reduce((sum, r) => sum + r.creditHours, 0) * 100) / 100;
    const patch = { academicResults, completedCourses, failedCourses: [retakes[0]._id], unattendedCourses: [retakes[1]._id], gpa,
      academicStanding: 'Probation', advisingReasons: [...new Set([...u.advisingReasons, 'Probation', 'Unattended courses'])] };
    await new m.User({ ...u, ...patch }).validate(); await doc.validate();
    changes.push({ spec, u, doc, patch });
  }
  for (const [index, u] of students.entries()) {
    assert.equal(u.walletBalance, 0, 'Refusing to replace a nonempty wallet balance');
    assert.equal(await m.FinancialRecord.countDocuments({ student: u._id }), 0, 'Refusing to replace existing transactions');
    const course = courseByCode.get('CHEMP 102');
    for (const n of [1, 2]) {
      const request = new m.ExtraHoursRequest({ _id: keyId(`${u.studentId}:request:${n}`), student: u._id, advisor: u.assignedAdvisor || users.find(a => a.role === 'Advisor')?._id || coordinator._id, term: term._id,
        requestedCourses: [{ course: course._id, courseCode: course.code, courseName: course.name, creditHours: 2, isRepeated: false, pricePerHour: 800, subtotal: 1600 }],
        totalRequestedHours: 2, totalCost: 1600, coordinatorDecision: 'Approved', reviewedBy: coordinator._id,
        coordinatorResponseNote: 'Evaluation financial-history scenario.', settlementStatus: n === 1 ? 'Refunded' : 'Paid', settlementOption: 'Wallet', isHoursActivated: false });
      await request.validate(); requests.push(request);
      const date = new Date(`2026-10-0${n}T09:00:00Z`); date.setUTCMinutes(index);
      request.createdAt = date; request.updatedAt = date; request.reviewedAt = date;
      records.push(new m.FinancialRecord({ _id: keyId(`${u.studentId}:payment:${n}`), student: u._id, request: request._id,
        amount: 1600, recordType: 'Payment Receipt', settlementOption: 'Wallet', status: n === 1 ? 'Refunded' : 'Completed',
        transactionReference: `EVAL-${u.studentId}-PAY-${n}`, paymentMethod: 'Evaluation wallet payment', createdAt: date, updatedAt: date }));
    }
    const date = new Date('2026-10-03T09:00:00Z'); date.setUTCMinutes(index);
    records.push(new m.FinancialRecord({ _id: keyId(`${u.studentId}:refund`), student: u._id, request: keyId(`${u.studentId}:request:1`), amount: 1600,
      recordType: 'Refund', settlementOption: 'Wallet', status: 'Completed', transactionReference: `EVAL-${u.studentId}-REF-1`,
      reversalReason: 'Evaluation refund after cancellation of an extra-hours payment.', reversedBy: coordinator._id, reversedAt: date, createdAt: date, updatedAt: date }));
  }
  for (const record of records) await record.validate();
  for (const o of editableOfferings.filter(o => o.isModified())) await o.validate();
  const summary = { academicChanges: changes.map(c => ({ student: c.u.fullName, failed: c.spec.failed, unattended: c.spec.unattended, registeredCredits: c.doc.totalRegisteredHours, removedFromCurrent: c.spec.removed })), wallets: 10, requests: requests.length, transactions: records.length, openingBalance: 5000, finalBalance: 3400 };
  console.log(JSON.stringify({ mode: apply ? 'apply' : 'preview', ...summary }));
  if (apply) {
    if (!output) throw new Error('--output is required for the pre-change backup');
    await writeFile(`${output}-backup.json`, JSON.stringify({ users: students.map(({ password, calendarSync, ...u }) => u), schedules: schedules.filter(s => changes.some(c => String(c.u._id) === String(s.student))), offerings: offeringBefore }, null, 2));
    for (const kind of ['ExtraHoursRequest', 'FinancialRecord']) await m[kind].createCollection();
    await mongoose.connection.transaction(async session => {
      for (const u of students) {
        const change = changes.find(c => String(c.u._id) === String(u._id));
        const result = await m.User.updateOne({ _id: u._id, updatedAt: u.updatedAt }, { $set: { ...(change?.patch || {}), walletBalance: 3400 } }, { session, runValidators: true });
        assert.equal(result.matchedCount, 1, 'User changed concurrently; transaction aborted');
      }
      for (const c of changes) {
        const original = schedules.find(s => String(s._id) === String(c.doc._id));
        const result = await m.Schedule.updateOne({ _id: original._id, updatedAt: original.updatedAt }, { $set: {
          selectedCourses: c.doc.selectedCourses, assignedSlots: c.doc.assignedSlots, totalRegisteredHours: c.doc.totalRegisteredHours, remainingCreditHours: c.doc.remainingCreditHours } }, { session, runValidators: true });
        assert.equal(result.matchedCount, 1);
      }
      for (const o of editableOfferings.filter(o => o.isModified())) {
        const result = await m.CourseOffering.updateOne({ _id: o._id, updatedAt: o.updatedAt }, { $set: { slots: o.slots, eligibleMajorGroups: o.eligibleMajorGroups } }, { session, runValidators: true });
        assert.equal(result.matchedCount, 1);
      }
      await m.ExtraHoursRequest.collection.insertMany(requests.map(r => r.toObject()), { session });
      await m.FinancialRecord.collection.insertMany(records.map(r => r.toObject()), { session });
    });
    for (const c of changes) {
      const candidates = await getMandatoryCandidates(coordinator, String(c.u._id), String(term._id));
      assert.ok([c.spec.failed, c.spec.unattended].every(code => candidates.candidates.some(r => r.code === code && r.mandatory)));
      const history = await getAcademicHistory(String(c.u._id), coordinator);
      assert.ok(history.failed.some(r => r.code === c.spec.failed)); assert.ok(history.unattended.some(r => r.code === c.spec.unattended));
      assert.ok(!history.completed.some(r => [c.spec.failed, c.spec.unattended].includes(r.courseCode)));
      assert.ok([c.spec.failed, c.spec.unattended].every(code => history.current.some(r => r.courseCode === code)));
      assert.ok(c.spec.removed.every(code => history.remaining.some(r => r.courseCode === code)));
      assert.equal(history.current.reduce((sum, r) => sum + r.creditHours, 0), c.doc.totalRegisteredHours);
    }
    for (const u of students) {
      const wallet = await getMyWallet(u); assert.equal(wallet.historyAvailable, true); assert.equal(wallet.transactions.length, 3);
      assert.equal(wallet.balance, 3400); assert.equal(wallet.openingBalance, 5000);
    }
    assert.deepEqual(await m.User.find({ role: 'Normal Student' }).lean(), users.filter(u => u.role === 'Normal Student'), 'Normal users must remain unchanged');
    await writeFile(`${output}-report.json`, JSON.stringify({ verified: true, ...summary }, null, 2));
    console.log('Verified Req 54, Req 61 and Req 89 through application services; normal students unchanged.');
  }
} finally { await mongoose.disconnect(); }
