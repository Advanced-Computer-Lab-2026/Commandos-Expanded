// Additive, isolated manual-test scenarios. Never reset existing test progress.
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import dns from 'node:dns';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadModels } from './seedSupport.js';
import { getDraftValidation, inspectDraft } from '../services/scheduleValidationService.js';
import { getBachelorProjectContext, getDraftCourseSlots } from '../services/bachelorProjectService.js';
import { checkDeadline, assertTermEditable } from '../services/academicTermService.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
dns.setServers(['8.8.8.8', '8.8.4.4']);
mongoose.set('autoCreate', false); mongoose.set('autoIndex', false);
const apply = process.argv.includes('--apply'), verify = process.argv.includes('--verify');
const tag = 'commandos-req79-20261110-v1';
const faculty = 'QA79', password = 'Req79-QA-2026!';
const id = (model, key) => new mongoose.Types.ObjectId(createHash('sha256').update(`${tag}:${model}:${key}`).digest('hex').slice(0, 24));
const ref = value => String(value?._id ?? value ?? '');
const now = new Date(), fixtures = [], scenarios = [], courseByKey = {}, offeringByKey = {};
let models;
function add(model, key, fields) {
  const document = new models[model]({ _id: id(model, key), ...fields, createdAt: now, updatedAt: now });
  fixtures.push({ model, key, document }); return document;
}

try {
  assert.notEqual(process.env.NODE_ENV, 'production', 'QA preparation is disabled in production.');
  models = await loadModels();
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 12000, autoCreate: false, autoIndex: false });
  assert.equal(mongoose.connection.name, 'test', 'Only the development test database is supported.');
  const terms = await models.AcademicTerm.find({ isCurrent: true }).lean();
  assert.equal(terms.length, 1, 'Exactly one current term is required.');
  const term = terms[0]; checkDeadline(term, 'advising'); assertTermEditable(term);
  const advisor = await models.User.findOne({ role: 'Advisor', email: 's2qa.advisor1@guc.edu.eg', isActive: true, isAdvisingActive: true }).lean()
    || await models.User.findOne({ role: 'Advisor', isActive: true, isAdvisingActive: true }).lean();
  const coordinator = await models.User.findOne({ role: 'Coordinator', isActive: true }).lean();
  assert.ok(advisor && coordinator, 'Active advisor and coordinator accounts are required.');
  const hash = await bcrypt.hash(password, 12);
  const periods = [['08:15', '09:45'], ['10:00', '11:30'], ['12:00', '13:30']];
  function course(key, name, day, options = {}) {
    const lectureOnly = options.lectureOnly === true;
    const document = add('Course', key, { code: `QA79-${key.toUpperCase()}`, name: `R79 QA - ${name}`,
      faculty, major: 'CS', facultyMajor: 'CS', recommendedSemester: 7, courseType: 'core', offeringSeason: 'All',
      creditHours: lectureOnly ? 2 : 6, totalHours: lectureOnly ? 2 : 6,
      lectureHours: 2, tutorialHours: lectureOnly ? 0 : 2, labHours: lectureOnly ? 0 : 2,
      prerequisites: options.prerequisites || [], prerequisiteCodes: [] });
    courseByKey[key] = document;
    const slots = (lectureOnly ? ['lecture'] : ['lecture', 'tutorial', 'lab']).map((componentType, index) => ({
      _id: id('Slot', `${key}:${index}`), componentType, major: 'CS', groupNumber: '7901',
      ...(componentType === 'lecture' ? {} : { tutorialNumber: '1' }), day,
      startTime: periods[index][0], endTime: periods[index][1], room: `QA79-${key}-${index}`,
      instructor: `R79 QA Instructor ${key}`, maxCapacity: options.full ? 1 : 60, assignedStudentCount: 0,
      remainingCapacity: options.full ? 1 : 60,
    }));
    if (options.alternate) slots.push({ ...slots[0], _id: id('Slot', `${key}:alternate`), day: 'Friday', room: `QA79-${key}-alternative` });
    offeringByKey[key] = add('CourseOffering', key, { course: document._id, term: term._id,
      academicYear: term.academicYear, season: term.season, isPublished: options.published !== false,
      eligibleMajorGroups: [{ major: 'CS', semester: 7 }], slots });
    return document;
  }
  course('base', 'Baseline course', 'Saturday');
  course('mandatory', 'Missing mandatory course', 'Sunday');
  course('prereq', 'Prerequisite foundation', 'Monday');
  course('advanced', 'Course with unmet prerequisite', 'Tuesday', { prerequisites: [courseByKey.prereq._id] });
  course('unpublished', 'Unpublished offering', 'Wednesday', { published: false });
  course('clasha', 'Clashing course A', 'Wednesday', { lectureOnly: true });
  course('clashb', 'Clashing course B', 'Wednesday', { lectureOnly: true, alternate: true });
  course('capacity', 'Unreserved assigned slot', 'Thursday', { lectureOnly: true });
  course('full', 'Full but already reserved', 'Friday', { lectureOnly: true, full: true });
  for (const [index, day] of ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday'].entries()) course(`hours${index + 1}`, `Credit-limit course ${index + 1}`, day);
  course('spare', 'Approval for an unregistered course', 'Thursday');

  function scenario(number, label, keys, options = {}) {
    const key = String(number).padStart(2, '0');
    const student = add('User', key, { fullName: `R79 QA ${key} ${label}`, email: `r79qa.${key}@student.guc.edu.eg`,
      password: hash, role: 'Advising Student', studentType: 'Advising Student', isActive: true, assignedAdvisor: advisor._id,
      studentId: `96-790${key}`, faculty, major: 'CS', currentSemester: 7, gpa: 2, academicStanding: 'Good Academic Standing',
      creditHourAllowance: 28, workflowStatus: 'Draft', blockingStep: 'Awaiting Draft Completion',
      failedCourses: options.mandatory ? [courseByKey.mandatory._id] : [],
      academicResults: options.mandatory ? [{ course: courseByKey.mandatory._id, courseCode: courseByKey.mandatory.code,
        courseName: courseByKey.mandatory.name, grade: 'F', creditHours: 6, outcome: 'Failed', academicYear: '2025/2026', season: 'Winter' }] : [],
    });
    const selectedCourses = keys.map(key => ({ course: courseByKey[key]._id, courseCode: courseByKey[key].code,
      courseName: courseByKey[key].name, creditHours: courseByKey[key].creditHours, isMandatory: false }));
    const assignedSlots = options.missingSlots ? [] : keys.flatMap(key => offeringByKey[key].slots
      .filter(slot => ref(slot._id) !== ref(id('Slot', `${key}:alternate`))).map(slot => ({
        slotId: slot._id, course: courseByKey[key]._id, courseOffering: offeringByKey[key]._id,
        componentType: slot.componentType, major: slot.major, groupNumber: slot.groupNumber,
        tutorialNumber: slot.tutorialNumber, day: slot.day, startTime: slot.startTime, endTime: slot.endTime, room: slot.room,
        capacityReserved: options.unreserved !== true,
      })));
    const hours = selectedCourses.reduce((sum, row) => sum + row.creditHours, 0);
    const schedule = add('Schedule', key, { student: student._id, term: term._id, scheduleType: 'Advising', status: 'Draft',
      version: 1, selectedCourses, assignedSlots, totalRegisteredHours: hours, allowedCreditHours: 28,
      extraCreditHours: Math.max(0, hours - 28), remainingCreditHours: Math.max(0, 28 - hours), validationIssues: [] });
    let approval = null;
    if (options.approval) {
      const target = options.approval === 'wrong' ? courseByKey.spare : courseByKey.hours5;
      const pending = options.approval === 'pending';
      approval = add('ExtraHoursRequest', key, { student: student._id, advisor: advisor._id, term: term._id,
        requestedCourses: [{ course: target._id, courseCode: target.code, courseName: target.name, creditHours: 2,
          isRepeated: false, pricePerHour: 800, subtotal: 1600 }], totalRequestedHours: 2, totalCost: 1600,
        coordinatorDecision: pending ? 'Pending' : 'Approved', coordinatorResponseNote: 'R79 QA fixture: synthetic approval; no money was moved.',
        reviewedBy: pending ? null : coordinator._id, reviewedAt: pending ? null : now,
        settlementStatus: pending ? 'Awaiting Coordinator Approval' : 'Paid', isHoursActivated: !pending,
        settlementOption: pending ? 'None' : 'Wallet', paymentChoice: pending ? null : 'Pay Now' });
    }
    scenarios.push({ key, number, label, student, schedule, approval, expected: options.expected || [] });
  }
  const hoursKeys = ['hours1', 'hours2', 'hours3', 'hours4', 'hours5'];
  scenario(1, 'Missing Mandatory', ['base'], { mandatory: true, expected: ['MISSING_MANDATORY_COURSE'] });
  scenario(2, 'Missing Required Slots', ['base'], { missingSlots: true, expected: ['MISSING_REQUIRED_SLOT'] });
  scenario(3, 'Unmet Prerequisite', ['base', 'advanced'], { expected: ['UNMET_PREREQUISITES'] });
  scenario(4, 'Unpublished Offering', ['unpublished'], { expected: ['UNPUBLISHED_OFFERING', 'UNAVAILABLE_SLOT'] });
  scenario(5, 'Timetable Clash', ['clasha', 'clashb'], { expected: ['TIMETABLE_CLASH'] });
  scenario(6, 'Capacity Reservation', ['capacity'], { unreserved: true, expected: ['CAPACITY_ISSUE'] });
  scenario(7, 'Credit Limit Exceeded', hoursKeys, { expected: ['CREDIT_HOUR_LIMIT'] });
  scenario(8, 'Full Reserved Slot Valid', ['full']);
  scenario(9, 'Approved Extra Hours Valid', hoursKeys, { approval: 'active' });
  scenario(10, 'Pending Extra Hours', hoursKeys, { approval: 'pending', expected: ['CREDIT_HOUR_LIMIT'] });
  scenario(11, 'Wrong Course Approval', hoursKeys, { approval: 'wrong', expected: ['CREDIT_HOUR_LIMIT'] });

  // Counters belong solely to the newly created offerings and reflect every
  // real reservation. Scenario 06 intentionally has an unreserved snapshot.
  for (const offering of Object.values(offeringByKey)) for (const slot of offering.slots) {
    const assigned = scenarios.flatMap(s => s.schedule.assignedSlots).filter(s => ref(s.slotId) === ref(slot._id) && s.capacityReserved === true).length;
    slot.assignedStudentCount = assigned; slot.remainingCapacity = slot.maxCapacity - assigned;
  }
  for (const fixture of fixtures) await fixture.document.validate();
  for (const s of scenarios) {
    const approvals = s.approval?.coordinatorDecision === 'Approved' ? [s.approval.toObject()] : [];
    const result = inspectDraft({ student: s.student.toObject(), term, schedule: s.schedule.toObject(),
      courses: Object.values(courseByKey).map(c => c.toObject()), offerings: Object.values(offeringByKey).map(o => o.toObject()),
      removals: [], approvals, hourPolicy: { maxAllowed: 31 } });
    assert.deepEqual([...new Set(result.issues.map(i => i.code))].sort(), [...s.expected].sort(), `Unexpected issues in scenario ${s.key}`);
  }
  if (apply) {
    for (const model of ['User', 'Course', 'CourseOffering', 'Schedule', 'ExtraHoursRequest']) {
      const ids = fixtures.filter(f => f.model === model).map(f => f.document._id);
      assert.equal(await models[model].countDocuments({ _id: { $in: ids } }), 0, `${model} QA fixtures already exist; refusing to overwrite test progress.`);
    }
    assert.equal(await models.User.countDocuments({ $or: [{ email: /^r79qa\./ }, { studentId: /^96-790/ }] }), 0, 'QA user identities already exist.');
    assert.equal(await models.Course.countDocuments({ code: /^QA79-/ }), 0, 'QA course codes already exist.');
    const manifest = { tag, createdAt: now, term: { id: ref(term), name: term.name }, advisor: advisor.email,
      records: fixtures.map(f => ({ model: f.model, id: ref(f.document), key: f.key })) };
    await writeFile(new URL('./REQ79_VALIDATION_MANIFEST.json', import.meta.url), JSON.stringify(manifest, null, 2));
    await mongoose.connection.transaction(async session => {
      for (const model of ['User', 'Course', 'CourseOffering', 'Schedule', 'ExtraHoursRequest']) {
        const documents = fixtures.filter(f => f.model === model).map(f => f.document);
        if (documents.length) await models[model].insertMany(documents, { session });
      }
    });
  }
  const checks = [];
  if (apply || verify) for (const s of scenarios) {
    const result = await getDraftValidation(coordinator, ref(s.student));
    if (apply) assert.deepEqual([...new Set(result.issues.map(i => i.code))].sort(), [...s.expected].sort(), `Persisted scenario ${s.key} does not match expected rules.`);
    const page = await getBachelorProjectContext(advisor, ref(s.student));
    assert.ok(page.schedule && page.student, `Scenario ${s.key} cannot be opened from student details.`);
    const sampleCourse = s.schedule.selectedCourses[0];
    const slots = await getDraftCourseSlots(advisor, ref(s.student), ref(sampleCourse.course));
    checks.push({ studentId: s.student.studentId, name: s.student.fullName, valid: result.valid, issues: result.issues.map(i => i.message),
      editable: page.availability.allowed, slotChoices: slots.slots.length });
  }
  console.log(JSON.stringify({ mode: apply ? 'applied' : verify ? 'verified-existing' : 'preview', term: term.name,
    advisor: advisor.email, newUsers: scenarios.length, newCourses: Object.keys(courseByKey).length, checks }, null, 2));
  if (!apply && !verify) console.log('Preview passed. No database records changed. Use --apply to add dedicated fixtures.');
} catch (error) {
  console.error('Req 79 preparation failed:', error.name, error.message); process.exitCode = 1;
} finally { await mongoose.disconnect(); }
