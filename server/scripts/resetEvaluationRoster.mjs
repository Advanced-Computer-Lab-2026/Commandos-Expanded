// Database-only evaluation reset. No application or ordinary seed implementation is changed.
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import dns from 'node:dns';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadModels } from './seedSupport.js';
import { readCurriculum } from './curriculumData.js';
import { BachelorProjectSelection, bachelorEligibility, creditAllowance } from '../services/bachelorProjectService.js';
import { deriveWorkflow, listWorkflowDashboard } from '../services/workflowDashboardService.js';
import { withStudentWorkflows } from '../services/studentWorkflow.js';
import { inspectDraft } from '../services/scheduleValidationService.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
dns.setServers(['8.8.8.8', '8.8.4.4']);
mongoose.set('autoCreate', false); mongoose.set('autoIndex', false);
const hash = value => createHash('sha256').update(mongoose.mongo.BSON.serialize({ value })).digest('hex');
const tag = 'evaluation-roster-reset-2026-11-13';
const stableId = (model, key) => new mongoose.Types.ObjectId(createHash('sha256').update(`${tag}:${model}:${key}`).digest('hex').slice(0, 24));
const ref = value => String(value?._id ?? value ?? '');
const normalize = value => value.trim().toUpperCase().replace(/([A-Z]+)\s*(\d+)/, '$1 $2');
const now = new Date();
const snapshotArg = process.argv.find(a => a.startsWith('--snapshot='))?.slice(11);
const apply = process.argv.includes('--apply');
const statuses = ['Not Started', 'Draft', 'Ready for Student Review', 'Change Request Pending', 'Pending Approval',
  'Awaiting Payment Choice', 'Deferred to Next Installment', 'Ready to Process', 'Processed', 'Reopened'];
let backupPath;

try {
  assert.notEqual(process.env.NODE_ENV, 'production');
  const models = await loadModels(); models.BachelorProjectSelection = BachelorProjectSelection;
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  const db = mongoose.connection.db;
  assert.equal(db.databaseName, 'test', 'Reset is restricted to the explicitly inspected Atlas test database.');
  if (!snapshotArg) {
    assert.ok(!apply, 'Create a backup first; apply must reference its snapshot.');
    backupPath = join(tmpdir(), `commandos-full-backup-${now.toISOString().replaceAll(/[:.]/g, '-')}`);
    await mkdir(backupPath, { recursive: true });
    const manifest = { database: db.databaseName, capturedAt: now.toISOString(), collections: [] };
    const collections = await db.listCollections({ type: 'collection' }).toArray();
    const snapshots = [];
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        snapshots.length = 0;
        for (const c of collections) {
          const rows = await db.collection(c.name).find({}, { session }).sort({ _id: 1 }).toArray();
          snapshots.push({ name: c.name, rows });
        }
      }, { readConcern: { level: 'snapshot' } });
    } finally { await session.endSession(); }
    for (const { name, rows } of snapshots) {
      // MongoDB collection names are case-sensitive; Windows filenames are not.
      const file = `${Buffer.from(name).toString('hex')}.bson`;
      const indexes = await db.collection(name).listIndexes().toArray();
      await writeFile(join(backupPath, file), mongoose.mongo.BSON.serialize({ rows }));
      manifest.collections.push({ name, count: rows.length, digest: hash(rows), file, indexes });
    }
    await writeFile(join(backupPath, 'manifest.json'), JSON.stringify(manifest, null, 2));
    console.log(JSON.stringify({ backupPath, collections: manifest.collections.map(({ name, count }) => ({ name, count })) }, null, 2));
  } else {
    backupPath = snapshotArg;
    const manifest = JSON.parse(await readFile(join(backupPath, 'manifest.json'), 'utf8'));
    assert.equal(manifest.database, 'test');
    const snapshot = new Map();
    for (const c of manifest.collections) {
      const { rows } = mongoose.mongo.BSON.deserialize(await readFile(join(backupPath, c.file)));
      assert.equal(hash(rows), c.digest, `Backup integrity failed for ${c.name}`);
      snapshot.set(c.name, rows);
    }
    const old = model => snapshot.get(models[model].collection.name) || [];
    const result = new Map(manifest.collections.map(c => [c.name, []]));
    const put = (model, key, values) => {
      const doc = new models[model]({ _id: stableId(model, key), ...values, createdAt: now, updatedAt: now });
      const name = models[model].collection.name;
      if (!result.has(name)) result.set(name, []);
      result.get(name).push(doc);
      return doc;
    };
    const raw = (model, values) => {
      const name = models[model].collection.name;
      if (!result.has(name)) result.set(name, []);
      result.get(name).push(values);
      return values;
    };
    const existingUsers = old('User');
    const existingByEmail = new Map(existingUsers.map(u => [u.email, u]));
    const retain = email => { const u = existingByEmail.get(email); assert.ok(u, `Required existing user missing: ${email}`); return u; };
    const advisors = existingUsers.filter(u => u.role === 'Advisor');
    assert.ok(advisors.length > 0);
    for (const a of advisors) raw('User', a); // Exact BSON before-image, including passwords/active roster flags.
    const staff = ['dev.admin@guc.edu.eg', 's2qa.admin@guc.edu.eg', 'dev.coordinator@guc.edu.eg', 's2qa.coordinator@guc.edu.eg'].map(retain);
    assert.equal(staff.filter(u => u.role === 'Administrator').length, 2);
    assert.equal(staff.filter(u => u.role === 'Coordinator').length, 2);
    for (const u of staff) raw('User', u);
    const coordinator = staff.find(u => u.role === 'Coordinator');
    const winterTerms = old('AcademicTerm').filter(t => t.name === 'Winter 2026' && t.season === 'Winter');
    assert.equal(winterTerms.length, 1);
    const term = { ...winterTerms[0], isCurrent: true };
    assert.ok(term.termEndDate > now && term.advisingDeadline > now, 'Winter 2026 must still be open.');
    raw('AcademicTerm', term);

    const { courses: curriculum, placeholders } = await readCurriculum();
    assert.equal(curriculum.length, 65, 'Unexpected saved curriculum size; review source before destructive reset.');
    const languageSemesters = { 'AS 102': 1, 'SM 101': 2, 'CPS 402': 3, 'RPW 401': 4 };
    const oldCourses = new Map(old('Course').map(c => [normalize(c.code), c]));
    const catalogue = curriculum.map(source => {
      const { sourceRows, cohortSemesters, cohorts, ...fields } = source;
      const previous = oldCourses.get(fields.code);
      const language = /^(AS|SM|CPS|RPW|DE) /.test(fields.code);
      if (language) { fields.tutorialHours = fields.creditHours; fields.lectureHours = 0; fields.labHours = 0; }
      if (languageSemesters[fields.code]) fields.recommendedSemester = languageSemesters[fields.code];
      return put('Course', fields.code, { ...fields, _id: previous?._id || stableId('Course', fields.code),
        isDeleted: false, prerequisites: [], createdAt: previous?.createdAt || now });
    });
    const courseById = new Map(catalogue.map(c => [ref(c), c]));
    const courseByCode = new Map(catalogue.map(c => [c.code, c]));
    const cohortByCode = new Map(curriculum.map(c => [c.code, languageSemesters[c.code]
      ? [{ major: 'Both', semester: languageSemesters[c.code] }] : c.cohorts]));
    for (const c of catalogue) c.prerequisites = c.prerequisiteCodes.map(code => { assert.ok(courseByCode.has(code)); return courseByCode.get(code)._id; });
    const retainedOfferings = old('CourseOffering').filter(o => ref(o.term) === ref(term) && courseById.has(ref(o.course)));
    const offerings = retainedOfferings.map(before => {
      const o = put('CourseOffering', ref(before), { ...before, slots: before.slots.map(s => ({ ...s, assignedStudentCount: 0, remainingCapacity: s.maxCapacity })) });
      return o;
    });
    const offeringById = new Map(offerings.map(o => [ref(o), o]));
    const offeringByCourse = new Map(offerings.map(o => [ref(o.course), o]));
    const originalTemplates = old('ScheduleTemplate').filter(t => ref(t.term) === ref(term));
    let cleanedTemplates = 0;
    for (const t of originalTemplates) {
      const ids = t.courseIds.filter(value => courseById.has(ref(value)));
      const slots = t.slots.filter(s => courseById.has(ref(s.course)) && offeringById.has(ref(s.courseOffering))
        && offeringById.get(ref(s.courseOffering)).slots.some(slot => ref(slot) === ref(s.slotId)));
      const changed = ids.length !== t.courseIds.length || slots.length !== t.slots.length;
      if (changed) cleanedTemplates++;
      put('ScheduleTemplate', ref(t), { ...t, courseIds: ids, courseCodes: ids.map(value => courseById.get(ref(value)).code), slots,
        isPublished: ids.length && slots.length ? t.isPublished : false });
    }
    const instructors = old('Instructor');
    assert.ok(instructors.length <= 20, 'Existing instructor roster exceeds the requested count.');
    for (const instructor of instructors) raw('Instructor', instructor);
    const names = ['Ahmed Mostafa', 'Salma Hassan', 'Omar Ibrahim', 'Dina Mahmoud', 'Youssef Adel', 'Nour Khaled',
      'Karim Tarek', 'Mona Sherif', 'Hassan Samir', 'Farida Wael', 'Mahmoud Nabil', 'Laila Hossam', 'Amira Yassin', 'Tamer Emad', 'Rana Ashraf'];
    for (let i = instructors.length; i < 20; i++) put('Instructor', String(i), { fullName: names[i - instructors.length],
      name: names[i - instructors.length], email: `evaluation.instructor${i + 1}@guc.edu.eg`, role: 'Instructor' });
    const instructorIds = new Set(result.get(models.Instructor.collection.name).map(ref));
    for (const o of offerings) assert.ok(o.assignedInstructors.every(value => instructorIds.has(ref(value))), 'Preserved offering has a missing instructor.');

    const advisingEmails = [
      'eval.ziad.mostafa', 'eval.fares.hussein', 's2qa.start', 's2qa.review2', 'eval.omar.yassin',
      'eval.ali.hatem', 's2qa.gateway', 'eval.laila.samir', 's2qa.wallet', 'eval.basel.nasser',
      'eval.dalia.ibrahim', 'eval.nour.ahmed', 's2qa.mandatory', 's2qa.limit', 's2qa.draftslots',
      'eval.maya.saleh', 'eval.hana.mahmoud', 's2qa.processed', 's2qa.reopened', 's2qa.bachelor',
    ].map(prefix => `${prefix}@student.guc.edu.eg`);
    const normalEmails = [
      'amr.sharaf', 'youssef.salaheldin', 'eval.omar.sherif', 'eval.salma.wael', 'eval.khaled.magdy',
      'eval.ahmed.khaled', 'eval.sara.adel', 'eval.hassan.ibrahim', 'eval.mariam.fathy', 'eval.yassin.emad',
      'eval.mohamed.tarek', 'eval.farah.nabil', 'eval.tarek.samir', 'eval.lina.mohamed', 'eval.hady.ashraf',
      'eval.karim.hossam', 'eval.nada.sameh', 'eval.seif.mahmoud', 'eval.heba.khaled', 'eval.zeyad.osama',
    ].map(prefix => `${prefix}@student.guc.edu.eg`);
    const advisorById = new Map(advisors.map(a => [ref(a), a]));
    const studentSpecs = [];
    const reasonSpecs = new Map([[0, 'Undeclared CS or DMET major'], [10, 'Undeclared CS or DMET major'],
      [8, 'Probation'], [11, 'Probation'], [9, 'More than two failed courses in a season'],
      [12, 'More than two failed courses in a season'], [13, 'Unattended courses'], [14, 'Unattended courses']]);
    function makeStudent(email, index, advising) {
      const before = retain(email);
      assert.equal(before.role, advising ? 'Advising Student' : 'Normal Student');
      const semester = [1, 5, 7, 9][Math.floor(index / 5)];
      const reason = advising ? reasonSpecs.get(index) || 'Transfer from another major/university' : null;
      const major = reason === 'Undeclared CS or DMET major' ? null : before.major || (index % 2 ? 'DMET' : 'CS');
      const failed = advising && [9, 12].includes(index) ? ['EDPT 201', 'CHEMP 102', 'DE 303'] : [];
      const unattended = advising && [13, 14].includes(index) ? ['CHEMP 102'] : [];
      const missing = new Set([...failed, ...unattended]);
      const passed = catalogue.filter(c => !missing.has(c.code) && cohortByCode.get(c.code).some(g => [major, 'Both'].includes(g.major) && g.semester < semester));
      const probation = reason === 'Probation';
      const resultRow = (c, outcome) => {
        const placement = Math.min(...cohortByCode.get(c.code).filter(g => [major, 'Both'].includes(g.major)).map(g => g.semester));
        const y = 2026 - Math.max(1, Math.ceil((semester - placement) / 2));
        return { course: c._id, courseCode: c.code, courseName: c.name, grade: outcome === 'Passed' ? probation ? 'D' : 'B' : outcome === 'Failed' ? 'F' : 'U',
          outcome, academicYear: `${y}/${y + 1}`, season: placement % 2 ? 'Winter' : 'Spring', creditHours: c.creditHours };
      };
      const results = [...passed.map(c => resultRow(c, 'Passed')), ...failed.map(code => resultRow(courseByCode.get(code), 'Failed')),
        ...unattended.map(code => resultRow(courseByCode.get(code), 'Unattended'))];
      const credits = results.reduce((sum, r) => sum + r.creditHours, 0);
      const gradePoints = { B: 2, D: 4, F: 5, U: 5 };
      const gpa = credits ? Math.round(results.reduce((sum, r) => sum + r.creditHours * gradePoints[r.grade], 0) / credits * 100) / 100 : 2;
      const advisor = advising ? advisorById.get(ref(before.assignedAdvisor)) || advisors[index % advisors.length] : null;
      const state = advising ? statuses[index % 10] : null;
      const values = { ...before, role: advising ? 'Advising Student' : 'Normal Student', studentType: advising ? 'Advising Student' : 'Normal Student',
        currentSemester: semester, major, faculty: 'MET', isActive: true, assignedAdvisor: advisor?._id || null,
        gpa, academicStanding: probation ? 'Probation' : 'Good Academic Standing', consecutiveProbationCount: probation ? 1 : 0,
        probationAssessmentTerm: null, workflowStatus: state, blockingStep: advising ? 'Awaiting Draft Creation' : 'Awaiting Schedule Processing',
        advisingReasons: reason ? [reason] : [], academicResults: results, completedCourses: results.filter(r => r.outcome === 'Passed'),
        failedCourses: failed.map(code => courseByCode.get(code)._id), unattendedCourses: unattended.map(code => courseByCode.get(code)._id),
        walletBalance: advising ? 10000 : 0, bachelorProjectEligibility: false, calendarSync: undefined,
        sessionVersion: (before.sessionVersion || 0) + 1 };
      for (const key of ['resetPasswordOTP', 'resetPasswordExpires', 'resetPasswordChallenge', 'resetPasswordAttempts', 'resetPasswordLastSentAt']) delete values[key];
      if (!advising) delete values.workflowStatus;
      const u = put('User', email, values);
      if (!advising) u.workflowStatus = undefined;
      u.creditHourAllowance = creditAllowance(u);
      u.bachelorProjectEligibility = advising && bachelorEligibility(u, catalogue).eligible;
      const spec = { user: u, advisor, desiredStatus: state, failed, unattended, advising, index };
      studentSpecs.push(spec);
      return spec;
    }
    const advisingSpecs = advisingEmails.map((email, i) => makeStudent(email, i, true));
    normalEmails.forEach((email, i) => makeStudent(email, i, false));
    const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
    function choices(spec, c, assigned = []) {
      const o = offeringByCourse.get(ref(c));
      if (!o?.isPublished || !o.eligibleMajorGroups.some(g => [spec.user.major, 'Both'].includes(g.major) && g.semester === spec.user.currentSemester)) return null;
      const selected = [];
      for (const type of ['lecture', 'tutorial', 'lab'].filter(type => c[`${type}Hours`] > 0)) {
        const slot = o.slots.find(s => s.componentType === type && [spec.user.major, 'Both', undefined].includes(s.major)
          && s.remainingCapacity > 0 && ![...assigned, ...selected].some(other => overlaps(s, other)));
        if (!slot) return null;
        selected.push(slot);
      }
      return selected.length ? { offering: o, slots: selected, course: c } : null;
    }
    function register(s, c, mandatory = false, request = null) {
      assert.ok(!s.selectedCourses.some(row => ref(row.course) === ref(c)));
      s.selectedCourses.push({ course: c._id, courseCode: c.code, courseName: c.name, creditHours: c.creditHours,
        isMandatory: mandatory, ...(request ? { extraHoursRequest: request._id } : {}) });
    }
    function assign(s, selection) {
      for (const slot of selection.slots) {
        slot.assignedStudentCount++; slot.remainingCapacity--;
        s.assignedSlots.push({ course: selection.course._id, courseOffering: selection.offering._id, slotId: slot._id,
          componentType: slot.componentType, major: slot.major, groupNumber: slot.groupNumber, tutorialNumber: slot.tutorialNumber,
          day: slot.day, startTime: slot.startTime, endTime: slot.endTime, room: slot.room, capacityReserved: true });
      }
    }
    for (const spec of advisingSpecs) {
      const { user: u, advisor, desiredStatus: state } = spec;
      if (state === 'Not Started') continue;
      const ready = ['Ready for Student Review', 'Change Request Pending', 'Ready to Process'].includes(state);
      const scheduleStatus = state === 'Processed' ? 'Processed' : ready ? 'Ready for Student Review' : 'Draft';
      const s = put('Schedule', ref(u), { student: u._id, term: term._id, scheduleType: 'Advising', status: scheduleStatus,
        version: state === 'Reopened' ? 2 : 1, selectedCourses: [], assignedSlots: [], allowedCreditHours: u.creditHourAllowance,
        ...(state === 'Reopened' ? { reopeningReason: 'Evaluation fixture: reopened for schedule corrections.' } : {}),
        ...(state === 'Processed' ? { processedAt: now, processedBy: advisor._id } : {}) });
      const mandatory = [...u.failedCourses, ...u.unattendedCourses].map(value => courseById.get(ref(value)));
      const passed = new Set(u.completedCourses.map(r => r.courseCode));
      const prerequisitesMet = c => c.prerequisiteCodes.every(code => passed.has(code));
      for (const c of mandatory) {
        register(s, c, true);
        const available = choices(spec, c, s.assignedSlots);
        if (available && (ready || state === 'Processed')) assign(s, available);
      }
      const selected = new Set(s.selectedCourses.map(row => ref(row.course)));
      const candidates = catalogue.filter(c => !selected.has(ref(c)) && !passed.has(c.code) && prerequisitesMet(c)
        && cohortByCode.get(c.code).some(g => [u.major, 'Both'].includes(g.major) && g.semester <= u.currentSemester))
        .sort((a, b) => a.creditHours - b.creditHours || a.code.localeCompare(b.code));
      const base = candidates.map(c => choices(spec, c, s.assignedSlots)).find(Boolean)
        || (!ready && state !== 'Processed' ? candidates.map(c => {
          const o = offeringByCourse.get(ref(c));
          return o?.isPublished && o.eligibleMajorGroups.some(g => [u.major, 'Both'].includes(g.major) && g.semester === u.currentSemester)
            ? { course: c, offering: o, slots: [] } : null;
        }).find(Boolean) : null);
      assert.ok(base, `No retained published slots for ${u.fullName}, ${u.major}, semester ${u.currentSemester}`);
      register(s, base.course);
      if (ready || state === 'Processed') assign(s, base);
      if (state === 'Change Request Pending') {
        const slot = s.assignedSlots[0]; assert.ok(slot);
        put('SlotChangeRequest', ref(u), { student: u._id, advisor: advisor._id, term: term._id, schedule: s._id,
          course: slot.course, componentType: slot.componentType, currentSlot: slot.toObject(),
          preferenceNote: 'Evaluation fixture: request another available non-clashing slot.', status: 'Pending' });
      }
      if (state === 'Pending Approval' && mandatory.length) {
        put('MandatoryRemovalRequest', ref(u), { student: u._id, advisor: advisor._id, term: term._id, course: mandatory[0]._id,
          reasonCategory: 'Makeup Eligibility', reasonDetails: 'First Makeup: evaluation request to review a mandatory designation.', status: 'Pending' });
      } else if (['Pending Approval', 'Awaiting Payment Choice', 'Deferred to Next Installment', 'Ready to Process'].includes(state)) {
        const additional = candidates.filter(c => ref(c) !== ref(base.course)).map(c => choices(spec, c, s.assignedSlots)).find(Boolean);
        assert.ok(additional, `No additional published course for ${u.fullName}`);
        const c = additional.course, pending = state === 'Pending Approval', activated = ['Deferred to Next Installment', 'Ready to Process'].includes(state);
        const deferred = state === 'Deferred to Next Installment';
        const settlementStatus = pending ? 'Awaiting Coordinator Approval' : activated ? deferred ? 'Deferred to Next Installment' : 'Paid' : 'Awaiting Payment Choice';
        const option = activated ? deferred ? 'Deferred Installment' : 'Wallet' : 'None';
        const r = put('ExtraHoursRequest', ref(u), { student: u._id, advisor: advisor._id, term: term._id,
          requestedCourses: [{ course: c._id, courseCode: c.code, courseName: c.name, creditHours: c.creditHours,
            isRepeated: false, pricePerHour: 800, subtotal: c.creditHours * 800 }], totalRequestedHours: c.creditHours, totalCost: c.creditHours * 800,
          coordinatorDecision: pending ? 'Pending' : 'Approved', settlementStatus, settlementOption: option, isHoursActivated: activated,
          ...(pending ? {} : { coordinatorResponseNote: 'Seeded evaluation approval; no real payment was taken.', reviewedBy: coordinator._id, reviewedAt: now }),
          ...(activated ? { paymentChoice: deferred ? 'Defer' : 'Pay Now' } : {}),
          ...(deferred ? { nextInstallmentTerm: 'Next university installment (evaluation)' } : {}) });
        if (activated) {
          register(s, c, false, r);
          if (ready) assign(s, additional);
          put('FinancialRecord', ref(u), { student: u._id, request: r._id, amount: r.totalCost,
            recordType: deferred ? 'Deferred-Payment Confirmation' : 'Payment Receipt', settlementOption: option,
            status: deferred ? 'Deferred' : 'Completed', confirmationDate: now,
            ...(deferred ? { deferredChargeReference: `EVAL-DEFER-${u.studentId}`, linkedInstallmentTerm: r.nextInstallmentTerm }
              : { transactionReference: `EVAL-PAID-${u.studentId}`, paymentMethod: 'Student wallet' }) });
          if (!deferred) u.walletBalance -= r.totalCost;
        }
      }
      s.totalRegisteredHours = s.selectedCourses.reduce((sum, row) => sum + row.creditHours, 0);
      s.extraCreditHours = Math.max(0, s.totalRegisteredHours - s.allowedCreditHours);
      const active = (result.get(models.ExtraHoursRequest.collection.name) || []).filter(r => ref(r.student) === ref(u) && r.isHoursActivated);
      const extraHours = active.reduce((sum, r) => sum + r.totalRequestedHours, 0);
      s.remainingCreditHours = Math.max(0, Math.min(34, s.allowedCreditHours + extraHours) - s.totalRegisteredHours);
      assert.ok(s.totalRegisteredHours <= s.allowedCreditHours + extraHours);
      if (u.bachelorProjectEligibility) put('BachelorProjectSelection', ref(u), { _id: u._id, season: 'Winter', selectedBy: advisor._id, version: 1 });
      put('ActivityLog', ref(u), { student: u._id, studentId: u.studentId,
        action: state === 'Processed' ? 'Schedule Processed' : state === 'Reopened' ? 'Schedule Reopened' : ready ? 'Marked Ready for Student Review' : 'Schedule Created',
        scheduleVersion: s.version, staffMember: advisor._id, staffFullName: advisor.fullName, staffEmail: advisor.email, staffRole: 'Advisor',
        reopeningReason: s.reopeningReason, metadata: { fixtureTag: tag, schedule: s._id, term: term._id, seeded: true } });
      const requests = (result.get(models.ExtraHoursRequest.collection.name) || []).filter(r => ref(r.student) === ref(u))
        .map(r => ({ ...r.toObject(), type: 'Extra Hours', status: r.coordinatorDecision }));
      requests.push(...(result.get(models.SlotChangeRequest.collection.name) || []).filter(r => ref(r.student) === ref(u))
        .map(r => ({ ...r.toObject(), type: 'Slot Change' })));
      requests.push(...(result.get(models.MandatoryRemovalRequest.collection.name) || []).filter(r => ref(r.student) === ref(u))
        .map(r => ({ ...r.toObject(), type: 'Mandatory Removal' })));
      const derived = deriveWorkflow(u, s, requests);
      assert.equal(derived.status, state, `Workflow backing mismatch for ${u.fullName}`);
      u.blockingStep = derived.blockingStep;
    }
    const allUserIds = new Set(result.get(models.User.collection.name).map(ref));
    for (const { user } of studentSpecs) {
      assert.ok(!user.assignedAdvisor || allUserIds.has(ref(user.assignedAdvisor)));
      assert.equal(user.password, retain(user.email).password);
    }
    for (const [collection, rows] of result) {
      for (const row of rows) {
        if (typeof row.validate === 'function') await row.validate();
        else {
          const model = Object.values(models).find(m => m.collection.name === collection);
          if (model) await new model(row).validate();
        }
      }
    }
    for (const o of offerings) for (const slot of o.slots) {
      assert.ok(slot.remainingCapacity >= 0);
      assert.equal(slot.assignedStudentCount + slot.remainingCapacity, slot.maxCapacity);
    }
    for (const spec of advisingSpecs) {
      if (!['Ready for Student Review', 'Change Request Pending', 'Ready to Process', 'Processed'].includes(spec.desiredStatus)) continue;
      const schedule = result.get(models.Schedule.collection.name).find(s => ref(s.student) === ref(spec.user));
      const approvals = (result.get(models.ExtraHoursRequest.collection.name) || []).filter(r => ref(r.student) === ref(spec.user) && r.isHoursActivated);
      const checked = inspectDraft({ student: spec.user, term, schedule, courses: catalogue, offerings, removals: [], approvals });
      assert.equal(checked.issues.length, 0, `Invalid completed schedule for ${spec.user.fullName}: ${checked.issues.map(i => i.message).join('; ')}`);
    }
    for (const role of ['Advising Student', 'Normal Student']) for (const semester of [1, 5, 7, 9]) {
      assert.equal(studentSpecs.filter(s => s.user.role === role && s.user.currentSemester === semester).length, 5);
    }
    const expectedCounts = [...result].map(([name, rows]) => ({ name, before: (snapshot.get(name) || []).length, after: rows.length }));
    const summary = { mode: apply ? 'apply' : 'preview', backupPath, database: 'test',
      advising: 20, normal: 20, semesterCountsPerType: { 1: 5, 5: 5, 7: 5, 9: 5 },
      administrators: 2, coordinators: 2, advisorsPreserved: advisors.length, instructors: 20,
      curriculumCourses: catalogue.length, removedExtraCourseCodes: old('Course').filter(c => !courseByCode.has(normalize(c.code))).map(c => c.code),
      winterOfferingsRetained: offerings.length, winterTemplatesRetained: originalTemplates.length, templatesCleaned: cleanedTemplates,
      emptyPlaceholdersNotInvented: placeholders.length, workflowCounts: Object.fromEntries(statuses.map(status => [status, advisingSpecs.filter(s => s.desiredStatus === status).length])),
      collections: expectedCounts };
    await writeFile(join(backupPath, 'reset-plan.json'), JSON.stringify(summary, null, 2));
    console.log(JSON.stringify(summary, null, 2));
    if (apply) {
      // Entire reset is one transaction. Recheck every collection so concurrent changes cannot be silently erased.
      await mongoose.connection.transaction(async session => {
        for (const c of manifest.collections) {
          const live = await db.collection(c.name).find({}, { session }).sort({ _id: 1 }).toArray();
          if (c.name === 'calendarconnections' && hash(live) !== c.digest) {
            // Background sync refreshes these disposable records continuously. Their removal is explicitly
            // part of the full reset; retain the exact transaction before-image as an additional backup.
            await writeFile(join(backupPath, `calendar-before-reset-${Date.now()}.bson`), mongoose.mongo.BSON.serialize({ rows: live }));
            await db.collection(c.name).deleteMany({}, { session });
          } else {
            assert.equal(hash(live), c.digest, `Database changed since backup: ${c.name}. Reset aborted without committing.`);
          }
        }
        const liveCollections = await db.listCollections({ type: 'collection' }).toArray();
        assert.ok(liveCollections.every(c => snapshot.has(c.name)), 'A new collection appeared after backup. Reset aborted.');
        for (const [name, rows] of result) {
          await db.collection(name).deleteMany({}, { session });
          if (rows.length) await db.collection(name).insertMany(rows.map(row => typeof row.toObject === 'function' ? row.toObject({ depopulate: true }) : row), { session });
        }
      }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
      const liveAdvisors = await db.collection(models.User.collection.name).find({ role: 'Advisor' }).sort({ _id: 1 }).toArray();
      assert.equal(hash(liveAdvisors), hash([...advisors].sort((a, b) => ref(a).localeCompare(ref(b)))));
      const dashboard = await listWorkflowDashboard({ studentType: 'Advising Student', limit: 100 });
      assert.equal(dashboard.total, 20);
      for (const spec of advisingSpecs) assert.equal(dashboard.items.find(item => item.email === spec.user.email)?.workflowStatus, spec.desiredStatus);
      for (const c of expectedCounts) assert.equal(await db.collection(c.name).countDocuments(), c.after, `Unexpected count ${c.name}`);
      const normals = await models.User.find({ role: 'Normal Student' }).lean();
      assert.ok((await withStudentWorkflows(normals)).every(u => !u.workflowStatus && u.blockingStep === 'Awaiting Schedule Processing'));
      const passwordCache = new Map();
      const safePassword = async u => {
        if (passwordCache.has(u.password)) return passwordCache.get(u.password);
        for (const candidate of ['DevOnly-Commandos-2026!', 'Sprint2-QA-2026!', 'Password123']) {
          if (await bcrypt.compare(candidate, u.password)) { passwordCache.set(u.password, candidate); return candidate; }
        }
        passwordCache.set(u.password, 'Unknown — unchanged'); return 'Unknown — unchanged';
      };
      const liveUsers = await db.collection('users').find().sort({ role: 1, currentSemester: 1, fullName: 1 }).toArray();
      const rows = [];
      for (const u of liveUsers) rows.push(`| ${u.fullName} | ${u.role} | ${u.email} | ${await safePassword(u)} | ${u.studentId || '—'} | ${u.major || '—'} | ${u.currentSemester || '—'} | ${u.workflowStatus || '—'} | ${(u.advisingReasons || []).join('; ') || '—'} | ${advisorById.get(ref(u.assignedAdvisor))?.fullName || '—'} |`);
      const report = [
        '# Evaluation database reset — 13 November 2026', '',
        `Atlas database test. ${liveUsers.length} users: 20 advising students, 20 normal students, ${advisors.length} unchanged advisors, two Administrators and two Coordinators.`,
        'Five students per type in each of semesters 1, 5, 7 and 9. Amr Sharaf and Youssef Omar are retained as CS normal students in semester 1.',
        `20 instructors, ${catalogue.length} curriculum courses, ${offerings.length} retained Winter 2026 offerings and ${originalTemplates.length} retained Winter 2026 templates.`,
        'All other academic terms and unrelated test data were removed. Templates that referenced deleted test courses were cleaned and left unpublished if empty.',
        'Existing retained passwords are unchanged. Normal students have no assigned schedule or workflow status and await schedule processing.',
        'Advising histories follow curriculum progression; semester-1 students have no past results. Every workflow state has two examples backed by schedules/requests where needed. Synthetic paid/deferred receipts represent evaluation data only.',
        'The saved MET/DMET worksheet extraction was used because the OneDrive workbook currently denies content access. English and German hours are entirely tutorial hours, as previously requested.',
        'Workflow warning: the Pending Work dashboard derives all ten statuses from schedules and requests. Some existing Students-page projections read only the schedule state and may show Draft/Ready for Student Review for request-driven states. No application code was changed.',
        '', `Full pre-reset backup: ${backupPath}`, '',
        '| Name | Role | Email | Verified test password | Student ID | Major | Semester | Stored workflow | Advising reason | Advisor |',
        '|---|---|---|---|---|---|---|---|---|---|', ...rows, '',
        '## Reset verification', '', 'All counts, retained advisor before-images, semester distributions, curriculum references, capacities, original retained password hashes and all ten dashboard statuses were checked.', '',
      ].join('\n');
      const reportPath = fileURLToPath(new URL('./EVALUATION_RESET_2026-11-13.md', import.meta.url));
      await writeFile(reportPath, report);
      await writeFile(join(backupPath, 'completed.json'), JSON.stringify({ completedAt: new Date(), summary, reportPath }, null, 2));
      console.log(JSON.stringify({ committed: true, verified: true, users: liveUsers.length, reportPath, backupPath }, null, 2));
    }
  }
} catch (error) {
  console.error('Evaluation reset stopped:', error.name, error.message);
  if (backupPath) console.error('Backup:', backupPath);
  process.exitCode = 1;
} finally { await mongoose.disconnect(); }
