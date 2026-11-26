// Additive evaluation fixtures. Does not clear collections or reset existing users.
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import dns from 'node:dns';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadModels } from './seedSupport.js';
import { BachelorProjectSelection, bachelorEligibility, creditAllowance, getBachelorProjectContext } from '../services/bachelorProjectService.js';
import { getGraduationPlanContext, getExitExamEligibility, validateGraduationPlan } from '../services/graduationPlanService.js';
import { getStaffFinancialRecord } from '../services/staffFinancialRecordsService.js';
import { listEligibleSwapRequests } from '../services/swapRequestService.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
dns.setServers(['8.8.8.8', '8.8.4.4']);
mongoose.set('autoCreate', false); mongoose.set('autoIndex', false);
const apply = process.argv.includes('--apply');
const tag = 'commandos-sprint2-qa-20261109-v1';
const password = 'Sprint2-QA-2026!';
const id = (kind, key) => new mongoose.Types.ObjectId(createHash('sha256').update(`${tag}:${kind}:${key}`).digest('hex').slice(0, 24));
const ref = value => String(value?._id ?? value ?? '');
const hash = value => createHash('sha256').update(mongoose.mongo.BSON.serialize({ value })).digest('hex');
const now = new Date();
const fixtures = [];
const specs = [];
let models;
let backupDirectory;
function add(model, key, fields) {
  const doc = new models[model]({ _id: id(model, key), ...fields, createdAt: now, updatedAt: now });
  fixtures.push({ model, key, doc });
  return doc;
}

try {
  assert.notEqual(process.env.NODE_ENV, 'production', 'Evaluation fixtures are forbidden in production.');
  models = await loadModels(); models.BachelorProjectSelection = BachelorProjectSelection;
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  assert.equal(mongoose.connection.name, 'test', 'Only the test database is supported.');
  const term = await models.AcademicTerm.findOne({ isCurrent: true }).lean();
  assert.ok(term && new Date(term.advisingDeadline) > now && new Date(term.normalStudentSwapDeadline) > now,
    'The current term must have open advising and swap deadlines. No existing term dates are changed.');
  assert.equal(term.season, 'Winter', 'This version prepares Winter evaluation scenarios.');
  const originalUsers = await models.User.collection.find().sort({ _id: 1 }).toArray();
  const originalUserIds = originalUsers.map(u => u._id);
  const originalCourses = await models.Course.collection.find().sort({ _id: 1 }).toArray();
  // Preserve past completion of archived curriculum courses too; eligibility still reads the complete catalogue.
  const courses = await models.Course.find().lean();
  const byCode = new Map(courses.map(c => [c.code, c]));
  const course = code => { const row = byCode.get(code); assert.ok(row, `Missing existing course ${code}`); return row; };
  const hashedPassword = await bcrypt.hash(password, 12);
  const staff = {};
  for (const [key, role, name] of [
    ['admin', 'Administrator', 'S2 QA Administrator'], ['coordinator', 'Coordinator', 'S2 QA Coordinator'],
    ['advisor1', 'Advisor', 'S2 QA Advisor One'], ['advisor2', 'Advisor', 'S2 QA Advisor Two'],
    ['removaladvisor', 'Advisor', 'S2 QA Course Removal Advisor'],
    ['rosteradvisor', 'Advisor', 'S2 QA Roster Removal Advisor'],
  ]) staff[key] = add('User', key, { fullName: name, email: `s2qa.${key}@guc.edu.eg`, password: hashedPassword,
    role, isActive: true, isAdvisingActive: role === 'Advisor' });

  function student(key, label, options = {}) {
    const { semester = 5, major = 'CS', role = 'Advising Student', failed = [], unattended = [],
      outstanding = null, probation = false, advisor = 'advisor1' } = options;
    const applicable = courses.filter(c => [major, 'Both', 'None'].includes(c.major));
    const notPassed = new Set([...(outstanding || []), ...failed, ...unattended]);
    const completed = applicable.filter(c => !notPassed.has(c.code)
      && (outstanding ? true : c.recommendedSemester < semester));
    const result = (c, outcome = 'Passed') => {
      const s = Number(c.recommendedSemester) || 1;
      const start = Number(term.academicYear.slice(0, 4)) - Math.max(1, Math.ceil((semester - s) / 2));
      return { course: c._id, courseCode: c.code, courseName: c.name, grade: outcome === 'Passed' ? 'B' : outcome === 'Failed' ? 'F' : 'U',
        outcome, academicYear: `${start}/${start + 1}`, season: s % 2 ? 'Winter' : 'Spring', creditHours: c.creditHours };
    };
    const u = add('User', key, { fullName: `S2 QA ${label}`, email: `s2qa.${key}@student.guc.edu.eg`, password: hashedPassword,
      role, studentType: role, isActive: true, faculty: 'MET', major, currentSemester: semester,
      studentId: `97-${80001 + specs.length}`, gpa: probation ? 3.9 : 2,
      academicStanding: probation ? 'Probation' : 'Good Academic Standing', assignedAdvisor: role === 'Advising Student' ? staff[advisor]._id : null,
      advisingReasons: role === 'Advising Student' ? [probation ? 'Probation' : 'Transfer from another major/university',
        ...(unattended.length ? ['Unattended courses'] : []), ...(failed.length > 2 ? ['More than two failed courses in a season'] : [])] : [],
      workflowStatus: role === 'Advising Student' ? 'Not Started' : 'Schedule Assigned',
      blockingStep: role === 'Advising Student' ? 'Awaiting Draft Creation' : 'None',
      walletBalance: 20000, completedCourses: completed.map(c => result(c)),
      academicResults: [...completed.map(c => result(c)), ...failed.map(c => result(course(c), 'Failed')),
        ...unattended.map(c => result(course(c), 'Unattended'))],
      failedCourses: failed.map(c => course(c)._id), unattendedCourses: unattended.map(c => course(c)._id),
    });
    u.creditHourAllowance = creditAllowance(u); u.bachelorProjectEligibility = bachelorEligibility(u, courses).eligible;
    specs.push({ key, label, email: u.email, studentId: u.studentId, advisor: role === 'Advising Student' ? staff[advisor].email : null, user: u });
    return u;
  }
  const users = {};
  users.start = student('start', 'Start New Draft', { semester: 3 });
  users.mandatory = student('mandatory', 'Failed And Unattended', { failed: ['CSEN 301'], unattended: ['CHEMP 102'] });
  users.limit = student('limit', 'Mandatory Allowance Limit', { probation: true, failed: ['MATH 103', 'CSEN 102', 'PHYS 101', 'MATH 501'] });
  users.draftslots = student('draftslots', 'Editable Course Slots');
  users.review = student('review', 'Review Ready Slot Requests');
  users.review2 = student('review2', 'Other Advisor Review Ready', { advisor: 'advisor2' });
  users.processed = student('processed', 'Processed Schedule');
  users.reopened = student('reopened', 'Reopened Schedule');
  users.bachelor = student('bachelor', 'Bachelor Winter Eligible', { semester: 7 });
  users.bachelorspring = student('bachelorspring', 'Bachelor Season Mismatch', { semester: 7 });
  users.wallet = student('wallet', 'Wallet Payment');
  users.gateway = student('gateway', 'Gateway Failure Retry', { advisor: 'advisor2' }); users.gateway.walletBalance = 0;
  users.defer = student('defer', 'Installment Deferral');
  users.finance = student('finance', 'Refund And Charge Cancellation', { semester: 7, advisor: 'advisor2' });
  for (const key of ['plandraft', 'plansubmitted', 'planaccepted']) users[key] = student(key, `Graduation ${key.slice(4)}`, {
    semester: 10, outstanding: ['CSEN 1001', 'HUMA 1001'], advisor: key === 'plansubmitted' ? 'advisor2' : 'advisor1' });
  for (const key of ['exitnew', 'exitpending', 'exitapproved', 'exitrejected']) users[key] = student(key, `Exit Exam ${key.slice(4)}`, {
    semester: 10, outstanding: ['CSEN 1003'], failed: ['CSEN 1003'], advisor: key === 'exitpending' ? 'advisor2' : 'advisor1' });
  for (const key of ['normal1', 'normal2', 'normal3', 'mismatch']) users[key] = student(key, `Normal ${key}`, { role: 'Normal Student' });
  users.rpwrepeat = student('rpwrepeat', 'Winter RPW Repeat', { semester: 7, failed: ['RPW 401'], advisor: 'removaladvisor' });
  users.removalapprove = student('removalapprove', 'Approve Mandatory Removal', { failed: ['CSEN 301'], advisor: 'removaladvisor' });
  users.removalreject = student('removalreject', 'Reject Mandatory Removal', { failed: ['CSEN 301'], advisor: 'removaladvisor' });
  users.rosterstudent = student('rosterstudent', 'Roster Removal Student', { advisor: 'rosteradvisor' });

  // Future published courses make the graduation builder usable without changing catalogue seasons.
  const nextYear = Number(term.academicYear.slice(0, 4)) + 1;
  const addTerm = (key, name, season, academicYear, start, end, deadline) => add('AcademicTerm', key, {
    name, season, academicYear, termStartDate: new Date(start), termEndDate: new Date(end),
    teachingStartDate: new Date(start), teachingEndDate: new Date(new Date(end).getTime() - 7 * 86400000),
    advisingDeadline: new Date(deadline), normalStudentSwapDeadline: new Date(deadline), isCurrent: false });
  let spring = await models.AcademicTerm.findOne({ season: 'Spring', academicYear: term.academicYear }).lean();
  if (!spring) spring = addTerm('spring', `S2 QA Spring ${nextYear}`, 'Spring', term.academicYear,
    `${nextYear}-02-01`, `${nextYear}-06-15`, `${nextYear}-03-01`);
  let summer = await models.AcademicTerm.findOne({ season: 'Summer', academicYear: term.academicYear }).lean();
  if (!summer) summer = addTerm('summer', `S2 QA Summer ${nextYear}`, 'Summer', term.academicYear,
    `${nextYear}-07-01`, `${nextYear}-08-25`, `${nextYear}-07-15`);
  const targetYear = nextYear + 3;
  addTerm('replication-target', `S2 QA Winter ${targetYear} Copy Target`, 'Winter', `${targetYear}/${targetYear + 1}`,
    `${targetYear}-09-01`, `${targetYear + 1}-01-31`, `${targetYear}-10-15`);

  const neededCodes = ['CSEN 501', 'CSEN 503', 'CSEN 502', 'MATH 501', 'DMET 501', 'CSEN 605',
    'CHEMP 102', 'PHYSP 301', 'EDPT 201', 'DE 303', 'DE 404', 'ELCT 201', 'CSEN 301',
    'MATH 103', 'CSEN 102', 'PHYS 101', 'RPW 401'];
  const offeringChanges = [];
  const offerings = new Map();
  const days = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
  const times = ['08:00', '09:30', '11:00', '12:30', '14:00', '15:30'];
  const endTimes = ['09:30', '11:00', '12:30', '14:00', '15:30', '17:00'];
  let position = 0;
  for (const code of neededCodes) {
    const c = course(code);
    const existing = await models.CourseOffering.findOne({ term: term._id, course: c._id });
    const o = existing || add('CourseOffering', code, { course: c._id, term: term._id, academicYear: term.academicYear,
      season: term.season, isPublished: true, eligibleMajorGroups: [], slots: [] });
    if (existing) offeringChanges.push({ doc: o, before: await models.CourseOffering.collection.findOne({ _id: existing._id }), expectedVersion: existing.__v ?? 0 });
    // Existing unpublished offerings remain unpublished; choose only existing published ones or newly created ones.
    assert.equal(o.isPublished, true, `Existing ${code} offering is unpublished; refuse to publish it implicitly.`);
    const majors = code === 'RPW 401' ? ['CS', 'DMET'] : ['CS'];
    const semesters = code === 'RPW 401' ? [7] : [3, 5, 7, 10];
    for (const semester of semesters) {
      for (const major of majors) {
        if (!o.eligibleMajorGroups.some(g => g.major === major && g.semester === semester)) {
          o.eligibleMajorGroups.push({ major, semester });
        }
      }
    }
    for (const type of ['lecture', 'tutorial', 'lab'].filter(type => c[`${type}Hours`] > 0)) {
      const p = position++;
      for (const [groupIndex, group] of ['9001', '9002', '9003'].entries()) {
        const maxCapacity = group === '9003' ? 1 : group === '9002' ? 2 : 60;
        o.slots.push({ _id: id('Slot', `${code}:${type}:${group}`), componentType: type, major: code === 'RPW 401' ? 'Both' : 'CS', groupNumber: group,
          ...(type !== 'lecture' ? { tutorialNumber: '1' } : {}), day: days[(Math.floor(p / 6) + groupIndex) % 6],
          startTime: times[p % 6], endTime: endTimes[p % 6], room: `S2QA-${neededCodes.indexOf(code) + 1}-${type}-${group}`,
          maxCapacity, assignedStudentCount: 0, remainingCapacity: maxCapacity, instructor: 'S2 QA Evaluation Instructor' });
      }
    }
    offerings.set(code, o);
  }
  for (const code of ['CSEN 1001', 'HUMA 1001']) {
    const c = course(code);
    const exists = await models.CourseOffering.findOne({ course: c._id, term: spring._id }).lean();
    if (exists) assert.ok(exists.isPublished, `Existing future offering ${code} must be published.`);
    else add('CourseOffering', `spring:${code}`, { course: c._id, term: spring._id, academicYear: spring.academicYear,
      season: 'Spring', isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 10 }], slots: [] });
  }
  // Leave the exit-exam course unavailable in the next three terms; do not unpublish unrelated offerings.
  const futureIds = await models.AcademicTerm.find({ $or: [
    { academicYear: term.academicYear, season: { $in: ['Spring', 'Summer'] } },
    { academicYear: `${nextYear}/${nextYear + 1}`, season: 'Winter' },
  ] }).distinct('_id');
  assert.equal(await models.CourseOffering.countDocuments({ course: course('CSEN 1003')._id, term: { $in: futureIds }, isPublished: true }), 0,
    'The selected exit-exam scenario has a published future repeat. No existing offering was changed.');

  const scheduleByKey = {};
  function schedule(key, codes, status = 'Draft', group = '9001', assign = false) {
    const u = users[key];
    // A current registration must not also award a past passing grade.
    u.completedCourses = u.completedCourses.filter(row => !codes.includes(row.courseCode));
    u.academicResults = u.academicResults.filter(row => row.outcome !== 'Passed' || !codes.includes(row.courseCode));
    const total = codes.reduce((sum, code) => sum + course(code).creditHours, 0);
    const s = add('Schedule', key, { student: u._id, term: term._id, scheduleType: u.role === 'Normal Student' ? 'Standard' : 'Advising',
      status, version: status === 'Reopened' ? 2 : 1, studyGroup: group, tutorialNumber: '1',
      selectedCourses: codes.map(code => { const c = course(code); return { course: c._id, courseCode: code, courseName: c.name,
        creditHours: c.creditHours, isMandatory: [...u.failedCourses, ...u.unattendedCourses].some(v => ref(v) === ref(c)) }; }),
      assignedSlots: [], totalRegisteredHours: total, allowedCreditHours: u.creditHourAllowance,
      extraCreditHours: Math.max(0, total - u.creditHourAllowance), remainingCreditHours: Math.max(0, u.creditHourAllowance - total),
      ...(status === 'Processed' ? { processedAt: now, processedBy: staff.advisor1._id } : {}),
      ...(status === 'Reopened' ? { reopeningReason: 'Seeded evaluation scenario: correct an incomplete schedule.' } : {}) });
    if (assign) for (const code of codes) {
      const o = offerings.get(code);
      for (const slot of o.slots.filter(sl => sl.groupNumber === group)) {
        slot.assignedStudentCount++; slot.remainingCapacity--;
        assert.ok(slot.remainingCapacity >= 0, `Negative capacity ${code}:${group}`);
        s.assignedSlots.push({ course: course(code)._id, courseOffering: o._id, slotId: slot._id, componentType: slot.componentType,
          major: slot.major, groupNumber: slot.groupNumber, tutorialNumber: slot.tutorialNumber,
          day: slot.day, startTime: slot.startTime, endTime: slot.endTime, room: slot.room, capacityReserved: true });
      }
    }
    u.workflowStatus = u.role === 'Normal Student' ? 'Schedule Assigned' : status;
    u.blockingStep = status === 'Draft' || status === 'Reopened' ? 'Awaiting Draft Completion'
      : status === 'Ready for Student Review' ? 'Awaiting Student Review' : 'None';
    scheduleByKey[key] = s;
    return s;
  }
  schedule('mandatory', []);
  schedule('rpwrepeat', []);
  for (const key of ['removalapprove', 'removalreject']) schedule(key, ['CSEN 301'], 'Draft', '9001', true);
  schedule('limit', ['MATH 103', 'CSEN 102', 'PHYS 101', 'MATH 501']); // 23/23 probation hours.
  schedule('draftslots', ['CSEN 501']);
  for (const key of ['review', 'review2']) schedule(key, ['CSEN 501'], 'Ready for Student Review', '9001', true);
  schedule('processed', ['CSEN 501'], 'Processed', '9001', true);
  schedule('reopened', ['CSEN 501'], 'Reopened');
  for (const key of ['bachelor', 'bachelorspring']) {
    assert.equal(users[key].bachelorProjectEligibility, true, `${key} must be eligible: ${JSON.stringify(bachelorEligibility(users[key], courses))}`);
    schedule(key, []);
    const doc = new BachelorProjectSelection({ _id: users[key]._id, season: key === 'bachelor' ? 'Winter' : 'Spring',
      selectedBy: staff.advisor1._id, version: 1 });
    fixtures.push({ model: 'BachelorProjectSelection', key, doc });
  }
  const baseCodes = ['CSEN 501', 'CSEN 503', 'CSEN 502', 'MATH 501', 'DMET 501', 'CSEN 605']; // 28 hours.
  for (const key of ['wallet', 'gateway', 'defer']) schedule(key, baseCodes);
  schedule('finance', ['CSEN 501', 'CSEN 503', 'CSEN 502', 'MATH 501', 'DMET 501', 'DE 303', 'DE 404']);
  const normalCodes = ['CSEN 501', 'CSEN 503'];
  for (const [i, key] of ['normal1', 'normal2', 'normal3'].entries()) {
    const group = String(9001 + i);
    const s = schedule(key, normalCodes, 'Processed', group, true);
    const t = add('ScheduleTemplate', key, { term: term._id, major: 'CS', semester: 5, studyGroup: group,
      courseIds: normalCodes.map(code => course(code)._id), courseCodes: normalCodes, slots: s.assignedSlots.toObject(), isPublished: true });
    s.sourceTemplate = t._id;
  }
  schedule('mismatch', ['MATH 501'], 'Processed', '9001', true);

  add('StudentPreference', 'mandatory', { student: users.mandatory._id, term: term._id, preferredDays: ['Sunday', 'Tuesday'],
    avoidedDays: ['Thursday'], desiredDaysOff: ['Saturday'], preferredTimeRanges: [{ startTime: '09:30', endTime: '15:30' }],
    optionalNote: 'S2 QA fixture: prefer late mornings; preferences must not override academic rules.' });
  for (const [i, status] of ['Pending', 'Approved', 'Rejected'].entries()) {
    const code = status === 'Approved' ? 'CHEMP 102' : 'CSEN 301';
    add('MandatoryRemovalRequest', `mandatory:${status}`, { student: users.mandatory._id, advisor: staff.advisor1._id,
      term: term._id, course: course(code)._id, reasonCategory: 'Makeup Eligibility', reasonDetails: 'S2 QA: first makeup eligibility.', status,
      ...(status !== 'Pending' ? { coordinatorResponseNote: `Seeded ${status.toLowerCase()} evaluation decision.`, reviewedBy: staff.coordinator._id, reviewedAt: now } : {}) });
  }
  for (const key of ['removalapprove', 'removalreject']) {
    add('MandatoryRemovalRequest', key, { student: users[key]._id, advisor: staff.removaladvisor._id,
      term: term._id, course: course('CSEN 301')._id, reasonCategory: 'Makeup Eligibility',
      reasonDetails: 'First Makeup: S2 QA fixture for a coordinator decision.', status: 'Pending' });
  }
  for (const [key, status] of [['review', 'Pending'], ['review2', 'Rejected']]) {
    const s = scheduleByKey[key], slot = s.assignedSlots[0];
    add('SlotChangeRequest', key, { student: users[key]._id, advisor: users[key].assignedAdvisor, term: term._id,
      schedule: s._id, course: course('CSEN 501')._id, componentType: slot.componentType, currentSlot: slot.toObject(),
      preferenceNote: 'S2 QA: compare group 9002 (one remaining seat) against full group 9003.', status,
      ...(status === 'Rejected' ? { responseNote: 'Seeded rejection; use this student to submit a fresh request.', resolvedBy: staff.coordinator._id, resolvedAt: now } : {}) });
  }
  const swapBase = { term: term._id, requesterStudent: users.normal1._id, requesterGroup: '9001', requesterSchedule: scheduleByKey.normal1._id,
    requesterCourseCodes: normalCodes, desiredGroups: ['9002'] };
  add('SwapRequest', 'open', { ...swapBase, status: 'Open' });
  add('SwapRequest', 'withdrawn', { ...swapBase, status: 'Withdrawn', withdrawnAt: new Date(now.getTime() - 86400000) });

  function extra(key, owner, code, decision, settlement = 'Awaiting Coordinator Approval', option = 'None', activated = false) {
    const c = course(code), repeated = owner === 'wallet';
    const pricePerHour = repeated ? 1000 : 800;
    const r = add('ExtraHoursRequest', key, { student: users[owner]._id, advisor: users[owner].assignedAdvisor, term: term._id,
      requestedCourses: [{ course: c._id, courseCode: c.code, courseName: c.name, creditHours: c.creditHours,
        isRepeated: repeated, pricePerHour, subtotal: c.creditHours * pricePerHour }], totalRequestedHours: c.creditHours,
      totalCost: c.creditHours * pricePerHour, coordinatorDecision: decision, settlementStatus: settlement, settlementOption: option,
      isHoursActivated: activated, ...(decision !== 'Pending' ? { coordinatorResponseNote: 'S2 QA seeded decision for payment testing.',
        reviewedBy: staff.coordinator._id, reviewedAt: now } : {}),
      ...(option === 'Wallet' || option === 'Payment Gateway' ? { paymentChoice: 'Pay Now' } : {}),
      ...(option === 'Deferred Installment' ? { paymentChoice: 'Defer', nextInstallmentTerm: `Spring ${nextYear}` } : {}) });
    return r;
  }
  // Repeated-course history is genuine within this fixture, and cannot also be marked passed.
  const repeat = course('DE 303');
  users.wallet.academicResults = users.wallet.academicResults.filter(r => r.courseCode !== repeat.code);
  users.wallet.completedCourses = users.wallet.completedCourses.filter(r => r.courseCode !== repeat.code);
  users.wallet.failedCourses.push(repeat._id);
  users.wallet.academicResults.push({ course: repeat._id, courseCode: repeat.code, courseName: repeat.name, grade: 'F', outcome: 'Failed',
    academicYear: `${nextYear - 2}/${nextYear - 1}`, season: 'Winter', creditHours: repeat.creditHours });
  extra('wallet-approved', 'wallet', 'DE 303', 'Approved', 'Awaiting Payment Choice');
  extra('gateway-approved', 'gateway', 'DE 404', 'Approved', 'Awaiting Payment Choice');
  extra('defer-approved', 'defer', 'ELCT 201', 'Approved', 'Awaiting Payment Choice');
  extra('pending', 'draftslots', 'CSEN 503', 'Pending');
  extra('rejected', 'draftslots', 'CSEN 605', 'Rejected', 'Cancelled');
  for (const [key, code, state, option, type] of [
    ['paid', 'DE 303', 'Paid', 'Wallet', 'Payment Receipt'],
    ['deferred', 'DE 404', 'Deferred to Next Installment', 'Deferred Installment', 'Deferred-Payment Confirmation'],
  ]) {
    const request = extra(`finance-${key}`, 'finance', code, 'Approved', state, option, true);
    scheduleByKey.finance.selectedCourses.find(row => row.courseCode === code).extraHoursRequest = request._id;
    const record = add('FinancialRecord', key, { student: users.finance._id, request: request._id, amount: request.totalCost,
      recordType: type, settlementOption: option, status: key === 'paid' ? 'Completed' : 'Deferred',
      ...(key === 'paid' ? { transactionReference: 'S2QA-SEEDED-WALLET-RECEIPT', paymentMethod: 'Student wallet' }
        : { deferredChargeReference: 'S2QA-SEEDED-DEFERRED-CHARGE', linkedInstallmentTerm: `Spring ${nextYear}` }), confirmationDate: now });
    record.$locals.fixtureExplanation = 'Synthetic evaluation record. No real payment was taken.';
  }

  for (const [key, status] of [['plandraft', 'Private Draft'], ['plansubmitted', 'Submitted'], ['planaccepted', 'Accepted']]) {
    const input = [{ termSeason: 'Spring', academicYear: term.academicYear,
      courses: ['CSEN 1001', 'HUMA 1001'].map(code => ({ course: course(code)._id, courseCode: code, creditHours: course(code).creditHours })), totalCreditHours: 8 }];
    add('GraduationPlan', key, { student: users[key]._id, advisor: users[key].assignedAdvisor, status, termsPlan: input,
      ...(status !== 'Private Draft' ? { submittedAt: now } : {}),
      ...(status === 'Accepted' ? { coordinatorDecision: 'Accepted', coordinatorNote: 'S2 QA accepted complete plan.',
        reviewedBy: staff.coordinator._id, reviewedAt: now, decisionHistory: [{ decision: 'Accepted', note: 'S2 QA accepted complete plan.',
          reviewedBy: staff.coordinator._id, reviewedAt: now }] } : {}) });
  }
  for (const [key, status] of [['exitpending', 'Pending'], ['exitapproved', 'Approved'], ['exitrejected', 'Rejected']]) {
    add('ExitExamRequest', key, { student: users[key]._id, advisor: users[key].assignedAdvisor, course: course('CSEN 1003')._id,
      reasonWhyCannotBeRepeated: 'S2 QA: Compiler is the only remaining failed course and has no published offering in the next three terms.', status,
      ...(status !== 'Pending' ? { coordinatorResponseNote: `S2 QA seeded ${status.toLowerCase()} exit-exam decision.`,
        reviewedBy: staff.coordinator._id, reviewedAt: now } : {}) });
  }
  for (const [key, s] of Object.entries(scheduleByKey)) {
    const u = users[key]; if (u.role !== 'Advising Student') continue;
    const action = s.status === 'Processed' ? 'Schedule Processed' : s.status === 'Reopened' ? 'Schedule Reopened'
      : s.status === 'Ready for Student Review' ? 'Marked Ready for Student Review' : 'Schedule Created';
    add('ActivityLog', key, { student: u._id, studentId: u.studentId, action, scheduleVersion: s.version,
      staffMember: u.assignedAdvisor, staffFullName: staff[ref(u.assignedAdvisor) === ref(staff.advisor2) ? 'advisor2' : 'advisor1'].fullName,
      staffEmail: staff[ref(u.assignedAdvisor) === ref(staff.advisor2) ? 'advisor2' : 'advisor1'].email, staffRole: 'Advisor',
      reopeningReason: s.reopeningReason, metadata: { fixtureTag: tag, schedule: s._id, term: term._id,
        note: 'Seeded display/filter scenario; not evidence that a missing lifecycle action executed.' } });
  }
  for (const [key, category, recipient, link] of [
    ['review', 'Schedule Review', users.review, '/student/schedule'],
    ['mandatory', 'Mandatory Removal', staff.coordinator, '/coordinator/mandatory-removal-requests'],
    ['slot', 'Slot Change', staff.advisor1, '/advisor/slot-changes'],
    ['extra', 'Extra Hours', staff.coordinator, '/coordinator/extra-hours-requests'],
    ['plan', 'Graduation Plan', staff.coordinator, '/coordinator/graduation-plans'],
    ['exit', 'Exit Exam', staff.coordinator, '/coordinator/exit-exams'],
    ['payment', 'Payment Confirmation', users.finance, '/student/extra-hours-payment'],
  ]) add('Notification', key, { recipientId: recipient._id, category, title: `S2 QA ${category}`,
    message: 'Seeded evaluation notification. Open the associated page to exercise the real workflow.', actionLink: link, isRead: false,
    eventKey: `${tag}:${key}` });

  // Validate every record and detect identifier collisions before making any changes.
  for (const { user } of specs) user.bachelorProjectEligibility = bachelorEligibility(user, courses).eligible;
  for (const { doc } of fixtures) await doc.validate();
  for (const { doc } of offeringChanges) await doc.validate();
  for (const { doc, model } of fixtures) {
    assert.equal(await models[model].collection.countDocuments({ _id: doc._id }), 0, `${model} fixture already exists; refusing to reset prior QA work.`);
  }
  assert.equal(await models.User.countDocuments({ $or: [{ email: { $in: fixtures.filter(f => f.model === 'User').map(f => f.doc.email) } },
    { studentId: { $in: specs.map(s => s.studentId) } }] }), 0, 'QA email/student ID is occupied.');
  for (const { doc } of offeringChanges) for (const slot of doc.slots) assert.equal(slot.remainingCapacity, slot.maxCapacity - slot.assignedStudentCount);
  const summary = { database: mongoose.connection.name, mode: apply ? 'apply' : 'dry-run', tag, term: term.name,
    createdCounts: Object.fromEntries([...new Set(fixtures.map(f => f.model))].map(model => [model, fixtures.filter(f => f.model === model).length])),
    augmentedExistingOfferings: offeringChanges.map(c => c.doc.course), existingUsersPreserved: originalUsers.length,
    passwordsOfExistingUsersChanged: false, courseCatalogueChanged: false };
  console.log(JSON.stringify(summary, null, 2));
  if (apply) {
    backupDirectory = join(tmpdir(), `commandos-sprint2-${now.toISOString().replaceAll(/[:.]/g, '-')}`);
    await mkdir(backupDirectory, { recursive: true });
    await writeFile(join(backupDirectory, 'before.bson'), mongoose.mongo.BSON.serialize({
      database: mongoose.connection.name, capturedAt: now, tag,
      offeringBeforeImages: offeringChanges.map(c => c.before), originalUserIds,
      originalUsersDigest: hash(originalUsers), originalCoursesDigest: hash(originalCourses),
      insertedRecords: fixtures.map(f => ({ collection: f.doc.collection.name, _id: f.doc._id })),
    }));
    await mongoose.connection.transaction(async session => {
      for (const { doc, before, expectedVersion } of offeringChanges) {
        // CAS prevents overwriting slots or seats changed since the read.
        const match = await doc.collection.findOne({ _id: before._id }, { session });
        assert.equal(hash(match), hash(before), 'An offering changed concurrently; no fixtures were committed.');
        const changed = await doc.collection.updateOne({ _id: before._id, __v: expectedVersion },
          { $set: { slots: doc.slots.toObject(), eligibleMajorGroups: doc.eligibleMajorGroups.toObject(), updatedAt: now }, $inc: { __v: 1 } }, { session });
        assert.equal(changed.modifiedCount, 1, 'Offering version changed; no fixtures were committed.');
      }
      for (const model of [...new Set(fixtures.map(f => f.model))]) {
        const rows = fixtures.filter(f => f.model === model).map(f => ({ ...f.doc.toObject({ depopulate: true }), fixtureTag: tag, createdAt: now, updatedAt: now }));
        await models[model].collection.insertMany(rows, { session });
      }
    });
    const afterUsers = await models.User.collection.find({ _id: { $in: originalUserIds } }).sort({ _id: 1 }).toArray();
    assert.equal(hash(afterUsers), hash(originalUsers), 'Original user data changed during evaluation setup.');
    assert.equal(hash(await models.Course.collection.find().sort({ _id: 1 }).toArray()), hash(originalCourses), 'Catalogue changed during setup.');
    // Verify real service readers, not just collection counts.
    const checks = {};
    for (const key of ['start', 'mandatory', 'limit', 'bachelor', 'bachelorspring', 'draftslots']) {
      const context = await getBachelorProjectContext(staff.advisor1, ref(users[key]));
      checks[key] = { eligibleForBachelor: context.eligibility.eligible, schedule: context.schedule?.status || 'No draft' };
    }
    const rpwDraft = await getBachelorProjectContext(staff.removaladvisor, ref(users.rpwrepeat));
    assert.equal(rpwDraft.permissions.canManageSchedule, true, 'The course removal advisor must manage the RPW draft.');
    assert.ok(rpwDraft.courseSelection?.mandatoryItems.some(row => row.code === 'RPW 401' && row.eligible && !row.selected),
      'The Winter RPW repeat must be selectable.');
    for (const key of ['removalapprove', 'removalreject']) {
      const draft = await getBachelorProjectContext(staff.removaladvisor, ref(users[key]));
      assert.ok(draft.courseSelection?.mandatoryItems.some(row => row.code === 'CSEN 301' && row.selected),
        `${key} must retain the mandatory course before review.`);
    }
    for (const key of ['exitnew', 'exitpending', 'exitapproved', 'exitrejected']) {
      const result = await getExitExamEligibility(staff.coordinator, ref(users[key]));
      assert.ok(result.eligible, `Exit-exam student ${key} is not eligible: ${result.reason}`);
      checks[key] = { remaining: result.course.code, eligible: result.eligible };
    }
    for (const key of ['plandraft', 'plansubmitted', 'planaccepted']) {
      const advisorActor = ref(users[key].assignedAdvisor) === ref(staff.advisor2) ? staff.advisor2 : staff.advisor1;
      const context = await getGraduationPlanContext(advisorActor, ref(users[key]));
      assert.equal(context.remainingCourses.length, 2);
      const plan = fixtures.find(f => f.model === 'GraduationPlan' && f.key === key).doc;
      const input = plan.termsPlan.map(t => ({ termSeason: t.termSeason, academicYear: t.academicYear,
        courses: t.courses.map(c => ({ course: ref(c.course), isExitExam: false })) }));
      const valid = await validateGraduationPlan(advisorActor, ref(users[key]), input, true);
      assert.ok(valid.complete); checks[key] = { complete: valid.complete };
    }
    const eligible = await listEligibleSwapRequests(users.normal2._id);
    assert.ok(eligible.items.some(item => item.requesterGroup === '9001'), 'The prepared swap is not eligible.');
    checks.normalSwap = 'Responder 9002 can see requester 9001';
    for (const key of ['paid', 'deferred']) {
      const record = await getStaffFinancialRecord(staff.coordinator, ref(id('FinancialRecord', key)));
      assert.ok(record.reversalAvailability.action, `Financial ${key} is not reversible: ${record.reversalAvailability.blocked}`);
      checks[key] = record.reversalAvailability.action;
    }
    await writeFile(join(backupDirectory, 'verification.json'), JSON.stringify({ summary, checks }, null, 2));
    const guide = [
      '# Sprint 2 evaluation database scenarios', '', `Prepared ${now.toISOString()} in Atlas database test. Current term: ${term.name}.`,
      '', `All NEW s2qa accounts use password: ${password}`, '', 'Existing accounts, passwords, grades, history, advisor assignments, and catalogue were preserved.',
      'Synthetic receipts and audit entries are labelled S2 QA. They do not represent real money or proof that missing lifecycle code executed.',
      '', '| Staff role | Email |', '|---|---|', ...Object.values(staff).map(u => `| ${u.role} | ${u.email} |`),
      '', '| Scenario | Student email | Student ID | Assigned advisor |', '|---|---|---|---|',
      ...specs.map(s => `| ${s.label} | ${s.email} | ${s.studentId} | ${s.advisor || 'None (normal student)'} |`),
      '', '## Testing order', '',
      '- Req 24: Admin → offerings → duplicate Winter 2026 into the empty S2 QA Winter copy-target term. Copies should remain unpublished.',
      '- Req 35–39: normal1 has an Open request for group 9002. Log in as normal2 to accept it; normal3 can create/withdraw a separate request. mismatch must not see the exact-course match.',
      '- Req 40–48: review has a Pending CSEN 501 request. Advisor One/coordinator can compare group 9002 (one seat) and group 9003 (full). review2 belongs to Advisor Two and can submit/withdraw a new request.',
      '- Req 59–60: bachelor is Winter-eligible, bachelorspring has a Spring intention and must be blocked in Winter. mandatory is not eligible. limit is a probation student with a 23-hour ceiling.',
      '- Req 62–74: start has no draft; mandatory has a draft, failed CSEN 301, unattended CHEMP 102, optional preferences, and removal request statuses. limit has exactly 23 mandatory hours and must not accept other courses. draftslots has selected CSEN 501 without slots; add/remove eligible courses and resume drafts.',
      '- Req 63–64: rpwrepeat has a selectable failed RPW 401 in Winter and no pending removal. Use removaladvisor to register it or submit a first-makeup removal.',
      '- Req 69: approve removalapprove and reject removalreject as coordinator, with a response note. Both start with a pending request and CSEN 301 registered in an open draft. Approval removes its hours and releases its slots. Rejection retains them.',
      '- Req 12: use rosteradvisor for roster removal. Only rosterstudent will become unassigned. Keep removaladvisor for the course-removal cases.',
      '- Req 75–78: open draftslots. Choose CSEN 501 components in group 9001; group 9002 has one seat and group 9003 is full. Change/remove slots and verify capacities.',
      '- Req 79–82: these ACTIONS are not implemented. Seeded review/processed/reopened states allow viewing, access-control and request tests, but cannot supply missing validation/process/reopen buttons.',
      '- Req 83–88, 95–96: Coordinator → extra-hours requests has Pending, Approved and Rejected examples across two advisors. Advisor One owns a Pending request for draftslots and can withdraw it. Use other eligible non-scheduled courses for new requests.',
      '- Req 90–94: wallet has an approved repeated DE 303 request and EGP 20,000 balance. gateway has EGP 0 and an approved request ready for Stripe test Checkout. defer has an approved ELCT 201 request for installment choice. Stripe test card outcomes require the Stripe CLI webhook listener; no real payment is taken.',
      '- Req 97–102, 127: finance has a paid wallet receipt and deferred charge, both reversible once. View/search/filter/export as admin/coordinator, then refund/cancel. All S2QA financial references are synthetic.',
      '- Req 103–107, 110–114: plandraft is editable, plansubmitted awaits coordinator decision, planaccepted is visible to its student. Each has exactly CSEN 1001 and HUMA 1001 remaining with published Spring offerings. Reject with a note, correct and resubmit as the owning advisor.',
      '- Req 108–109, 115: exitnew has no request; exitpending awaits a decision; exitapproved and exitrejected show outcomes. Each has only failed CSEN 1003 remaining and no published repeat in the next three terms.',
      '- Req 116: processed can authorize its own Google Calendar. Real Google OAuth configuration and user consent are still required; no OAuth tokens were fabricated or changed.',
      '- Req 117, 119–122: seeded unread notifications and real pending requests populate lists/dashboard. Perform new requests/decisions to test actual notification hooks. The current deadline is in December, so automatic near-deadline reminders are time-dependent.',
      '- Req 118: limit supplies probation data, but real warning delivery requires two completed probation assessments and a real deliverable student email. No warning email was sent or fabricated by this setup.',
      '- Req 123–126: filter/export the labelled S2 QA lifecycle audit examples. New automatic process/reopen events remain dependent on missing Req 81–82.',
      '', 'Known partial implementation defects from the code audit still apply; database population does not repair them.',
      '', `Backup and inserted-record manifest: ${backupDirectory}`, '', `Dataset tag: ${tag}. The script refuses to overwrite an existing dataset or reset test progress.`, '',
    ].join('\n');
    const guidePath = fileURLToPath(new URL('./SPRINT2_EVALUATION.md', import.meta.url));
    await writeFile(guidePath, guide);
    console.log(JSON.stringify({ committed: true, backupDirectory, guidePath, checks }, null, 2));
  } else console.log('Dry run validated. No database data changed. Pass --apply to add the fixtures.');
} catch (error) {
  console.error('Sprint 2 preparation failed:', error.name, error.message);
  if (backupDirectory) console.error('Backup/manifest:', backupDirectory);
  process.exitCode = 1;
} finally { await mongoose.disconnect(); }
