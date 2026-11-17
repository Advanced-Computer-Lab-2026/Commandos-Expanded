import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { loadModels } from '../scripts/seedSupport.js';
import { markReadyForReview, processSchedule, reopenSchedule } from '../services/scheduleLifecycleService.js';
import { requestMandatoryRemoval, reviewMandatoryRemoval } from '../services/bachelorProjectService.js';
import { seedSlotChange } from './helpers/slotChangeApp.js';
import { createSlotChangeRequest } from '../services/studentSlotChangeService.js';
import { decideRequest as decideSlotRequest, withdrawRequest as withdrawSlotRequest } from '../services/slotChangeAdjudicationService.js';
import { createSwapRequest, completeSwapRequest, withdrawSwapRequest } from '../services/swapRequestService.js';

let database, models, advisor, coordinator, student, term, course, offering, schedule;
const id = value => String(value._id ?? value);

before(async () => {
  database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(database.getUri());
  models = await loadModels();
  await Promise.all(Object.values(models).map(model => model.init()));
});
beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map(collection => collection.deleteMany({})));
  const account = (name, role, extra = {}) => models.User.create({ fullName: name,
    email: `${name.toLowerCase()}@${role.includes('Student') ? 'student.' : ''}guc.edu.eg`, role, password: 'test-only', ...extra });
  advisor = await account('IterationAdvisor', 'Advisor');
  coordinator = await account('IterationCoordinator', 'Coordinator');
  student = await account('IterationStudent', 'Advising Student', { assignedAdvisor: advisor._id,
    studentId: '99-12345', faculty: 'MET', major: 'CS', currentSemester: 5, gpa: 2, creditHourAllowance: 30 });
  const now = Date.now(), day = 86400000;
  term = await models.AcademicTerm.create({ name: 'Iteration Winter', academicYear: '2026/2027', season: 'Winter', isCurrent: true,
    termStartDate: new Date(now - day), termEndDate: new Date(now + 90 * day), teachingStartDate: new Date(now), teachingEndDate: new Date(now + 89 * day),
    advisingDeadline: new Date(now + 30 * day), normalStudentSwapDeadline: new Date(now + 30 * day) });
  course = await models.Course.create({ code: 'ITER 501', name: 'Iteration course', faculty: 'MET', major: 'CS', recommendedSemester: 5,
    creditHours: 2, totalHours: 2, lectureHours: 2, courseType: 'core', offeringSeason: 'Winter' });
  offering = await models.CourseOffering.create({ course: course._id, term: term._id, academicYear: term.academicYear,
    season: term.season, isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 5 }],
    slots: [{ componentType: 'lecture', major: 'CS', groupNumber: '1', day: 'Monday', startTime: '08:15', endTime: '09:45',
      room: 'A1', maxCapacity: 5, assignedStudentCount: 1, remainingCapacity: 4 }] });
  const slot = offering.slots[0];
  schedule = await models.Schedule.create({ student: student._id, term: term._id, scheduleType: 'Advising', status: 'Draft', version: 1,
    allowedCreditHours: 30, totalRegisteredHours: 2, remainingCreditHours: 28,
    selectedCourses: [{ course: course._id, courseCode: course.code, courseName: course.name, creditHours: 2 }],
    assignedSlots: [{ course: course._id, courseOffering: offering._id, slotId: slot._id, capacityReserved: true,
      componentType: 'lecture', major: 'CS', groupNumber: '1', day: slot.day, startTime: slot.startTime, endTime: slot.endTime, room: slot.room }] });
});
after(async () => { await mongoose.disconnect(); await database.stop(); });

test('same student can process, reopen and reprocess without duplicating courses or seats', async () => {
  for (let cycle = 0; cycle < 3; cycle++) {
    await markReadyForReview(advisor, id(student), { expectedVersion: schedule.version });
    schedule = await models.Schedule.findById(schedule._id);
    assert.equal(schedule.status, 'Ready for Student Review');
    await processSchedule(coordinator, id(student), { expectedVersion: schedule.version });
    schedule = await models.Schedule.findById(schedule._id);
    assert.equal(schedule.status, 'Processed');
    await assert.rejects(processSchedule(coordinator, id(student), { expectedVersion: schedule.version }), { status: 409 });
    if (cycle < 2) {
      await reopenSchedule(coordinator, id(student), { expectedVersion: schedule.version, reason: `Evaluation cycle ${cycle + 1}` });
      schedule = await models.Schedule.findById(schedule._id);
      assert.equal(schedule.status, 'Draft');
    }
  }
  assert.equal(schedule.selectedCourses.length, 1);
  assert.equal(schedule.assignedSlots.length, 1);
  const savedOffering = await models.CourseOffering.findById(offering._id);
  assert.deepEqual([savedOffering.slots[0].assignedStudentCount, savedOffering.slots[0].remainingCapacity], [1, 4]);
  assert.equal(await models.ActivityLog.countDocuments({ student: student._id, action: 'Schedule Processed' }), 3);
  assert.equal(await models.ActivityLog.countDocuments({ student: student._id, action: 'Schedule Reopened' }), 2);
});

test('mandatory removals repeat after rejection and after approval for another eligible course', async () => {
  const another = await models.Course.create({ code: 'ITER 503', name: 'Another failed course', faculty: 'MET', major: 'CS',
    recommendedSemester: 5, creditHours: 2, totalHours: 2, lectureHours: 2, courseType: 'core', offeringSeason: 'Winter' });
  await models.CourseOffering.create({ course: another._id, term: term._id, academicYear: term.academicYear, season: term.season,
    isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 5 }] });
  await models.User.updateOne({ _id: student._id }, { $set: { failedCourses: [course._id, another._id] } });
  const ask = async selected => {
    const current = await models.Schedule.findById(schedule._id);
    await requestMandatoryRemoval(advisor, id(student), { courseId: id(selected), reasonCategory: 'Makeup Eligibility',
      makeupAttempt: 'First Makeup', reasonDetails: 'Use the first makeup.', expectedVersion: current.version });
    return models.MandatoryRemovalRequest.findOne({ student: student._id, course: selected._id, status: 'Pending' });
  };
  const decide = async (request, decision) => reviewMandatoryRemoval(coordinator, id(request), {
    decision, responseNote: `Evaluation: ${decision}`, expectedVersion: request.__v || 0 });
  const rejected = await ask(course); await decide(rejected, 'Rejected');
  const approved = await ask(course); await decide(approved, 'Approved');
  const next = await ask(another); await decide(next, 'Approved');
  assert.equal(await models.MandatoryRemovalRequest.countDocuments({ student: student._id }), 3);
  assert.equal((await models.MandatoryRemovalRequest.findById(rejected._id)).status, 'Rejected');
  assert.equal((await models.MandatoryRemovalRequest.findById(approved._id)).status, 'Approved');
  const savedOffering = await models.CourseOffering.findById(offering._id);
  assert.deepEqual([savedOffering.slots[0].assignedStudentCount, savedOffering.slots[0].remainingCapacity], [0, 5]);
  await assert.rejects(ask(course), { status: 409 });
  assert.equal((await models.CourseOffering.findById(offering._id)).slots[0].remainingCapacity, 5);
});

test('slot-change attempts repeat after withdrawal, rejection and approval using the current slot', async () => {
  const f = await seedSlotChange();
  // The adjudication fixture predates the requirement that every component be assigned before student review.
  f.csenOffering.slots.push({ componentType: 'lab', major: 'Both', groupNumber: '1', tutorialNumber: 'T1', day: 'Friday',
    startTime: '12:00', endTime: '13:30', room: 'Lab', maxCapacity: 5, assignedStudentCount: 1, remainingCapacity: 4 });
  await f.csenOffering.save();
  const lab = f.csenOffering.slots.at(-1);
  await models.Schedule.updateOne({ _id: f.s1.schedule._id }, { $push: { assignedSlots: {
    course: f.csen._id, courseOffering: f.csenOffering._id, slotId: lab._id, componentType: 'lab', major: 'Both',
    groupNumber: '1', tutorialNumber: 'T1', day: lab.day, startTime: lab.startTime, endTime: lab.endTime, room: lab.room,
  } } });
  const ask = async () => {
    const current = await models.Schedule.findById(f.s1.schedule._id);
    const assigned = current.assignedSlots.find(slot => slot.componentType === 'tutorial');
    const result = await createSlotChangeRequest(f.s1.student, { scheduleId: id(current), courseId: id(assigned.course),
      componentType: 'tutorial', currentSlotId: id(assigned.slotId), preferenceNote: 'New evaluation attempt' });
    return models.SlotChangeRequest.findById(result.request.id);
  };
  await withdrawSlotRequest(f.s1.student, id(f.s1.request));
  const rejected = await ask();
  await decideSlotRequest(f.advisorA, id(rejected), { decision: 'Rejected', responseNote: 'Try another slot.' });
  const approved = await ask();
  await decideSlotRequest(f.advisorA, id(approved), { decision: 'Approved', replacementSlotId: id(f.tutorial('T2')), expectedScheduleVersion: 2 });
  const next = await ask();
  assert.equal(id(next.currentSlot.slotId), id(f.tutorial('T2')));
  await assert.rejects(ask(), { status: 409 });
  await decideSlotRequest(f.advisorA, id(next), { decision: 'Approved', replacementSlotId: id(f.tutorial('T1')), expectedScheduleVersion: 3 });
  assert.equal((await models.SlotChangeRequest.findById(f.s1.request._id)).status, 'Withdrawn');
  assert.equal((await models.SlotChangeRequest.findById(rejected._id)).status, 'Rejected');
  assert.equal((await models.SlotChangeRequest.findById(approved._id)).status, 'Approved');
  assert.equal(await models.SlotChangeRequest.countDocuments({ student: f.s1.student._id }), 4);
  const saved = await models.CourseOffering.findById(f.csenOffering._id);
  assert.deepEqual([saved.slots.id(f.tutorial('T1')._id).assignedStudentCount, saved.slots.id(f.tutorial('T2')._id).assignedStudentCount], [3, 1]);
});

test('same normal students can withdraw and complete successive swaps without duplicating seats', async () => {
  await models.User.updateOne({ _id: student._id }, { $set: { role: 'Normal Student', studentType: 'Normal Student', studyGroup: '1' } });
  await models.Schedule.updateOne({ _id: schedule._id }, { $set: { scheduleType: 'Standard', status: 'Processed', studyGroup: '1' } });
  offering.slots.push({ componentType: 'lecture', major: 'CS', groupNumber: '2', day: 'Tuesday', startTime: '08:15', endTime: '09:45',
    room: 'A2', maxCapacity: 5, assignedStudentCount: 1, remainingCapacity: 4 });
  await offering.save();
  const slots = offering.slots.map(slot => ({ course: course._id, courseOffering: offering._id, slotId: slot._id, componentType: 'lecture',
    major: 'CS', groupNumber: slot.groupNumber, day: slot.day, startTime: slot.startTime, endTime: slot.endTime, room: slot.room }));
  await models.ScheduleTemplate.insertMany(slots.map(slot => ({ term: term._id, major: 'CS', semester: 5, studyGroup: slot.groupNumber,
    courseIds: [course._id], courseCodes: [course.code], slots: [slot], isPublished: true })));
  const partner = await models.User.create({ fullName: 'Swap partner', email: 'iteration.partner@student.guc.edu.eg', role: 'Normal Student',
    studentType: 'Normal Student', password: 'test-only', major: 'CS', currentSemester: 5, studyGroup: '2' });
  await models.Schedule.create({ student: partner._id, term: term._id, scheduleType: 'Standard', status: 'Processed', studyGroup: '2',
    allowedCreditHours: 30, selectedCourses: schedule.selectedCourses, assignedSlots: [slots[1]] });
  const withdrawn = await createSwapRequest(student._id, { desiredGroups: ['2'] });
  await withdrawSwapRequest(student._id, withdrawn.id);
  const first = await createSwapRequest(student._id, { desiredGroups: ['2'] });
  await completeSwapRequest(partner._id, first.id);
  const second = await createSwapRequest(student._id, { desiredGroups: ['1'] });
  await completeSwapRequest(partner._id, second.id);
  await assert.rejects(completeSwapRequest(partner._id, first.id), { status: 409 });
  assert.equal((await models.SwapRequest.findById(withdrawn.id)).status, 'Withdrawn');
  assert.equal(await models.SwapRequest.countDocuments({ requesterStudent: student._id, status: 'Completed' }), 2);
  assert.equal((await models.Schedule.findById(schedule._id)).studyGroup, '1');
  assert.equal((await models.Schedule.findOne({ student: partner._id })).studyGroup, '2');
  assert.deepEqual((await models.CourseOffering.findById(offering._id)).slots.map(slot => slot.assignedStudentCount), [1, 1]);
});
