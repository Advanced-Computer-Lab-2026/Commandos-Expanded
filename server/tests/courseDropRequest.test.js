import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { startTestApp, seed } from './helpers/testApp.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import CourseDropRequest from '../models/CourseDropRequest.js';
import Notification from '../models/Notification.js';
import Schedule from '../models/Schedule.js';
import User from '../models/User.js';
import { viewSchedule } from '../services/findEligibleSwapGroupsService.js';

let app;
let f;
let course;

before(async () => { app = await startTestApp({ replicaSet: true }); });
after(() => app.stop());
beforeEach(async () => {
  f = await seed();
  await Promise.all([
    AcademicTerm.updateOne({ _id: f.schedule.term }, { isCurrent: true }),
    User.updateOne({ _id: f.alice._id }, { isAdvisingActive: true }),
  ]);
  course = await Course.create({
    code: 'CSEN 101', name: 'Introduction to Computer Science', creditHours: 6, totalHours: 6,
    courseType: 'core', offeringSeason: 'Winter',
  });
  await Promise.all([
    User.updateOne({ _id: f.sara._id }, { assignedAdvisor: f.alice._id }),
    Schedule.updateOne({ _id: f.schedule._id }, {
      status: 'Ready for Student Review',
      selectedCourses: [{ course: course._id, courseCode: course.code, courseName: course.name, creditHours: 6 }],
    }),
  ]);
});

const request = (student, reason = 'I need to adjust my course load.') => app.call('POST', '/advising/request-drop', student, {
  courseId: String(course._id), termId: String(f.schedule.term), reason,
});

describe('course drop requests', () => {
  it('accepts only advising students with a review-ready schedule and a selected course', async () => {
    await Schedule.updateOne({ _id: f.schedule._id }, { status: 'Draft' });
    assert.equal((await request(f.sara)).status, 409, 'a draft schedule cannot request a drop');
    await Schedule.updateOne({ _id: f.schedule._id }, { status: 'Ready for Student Review' });
    assert.equal((await app.call('POST', '/advising/request-drop', f.sara, {
      courseId: String(new mongoose.Types.ObjectId()), termId: String(f.schedule.term), reason: 'Not on the schedule',
    })).status, 400);
    assert.equal((await request(f.sara, '   ')).status, 400);
    assert.equal((await app.call('POST', '/advising/request-drop', f.sara)).status, 400);
    assert.equal((await request(f.nour)).status, 403, 'normal students cannot request a drop');
  });

  it('persists pending requests, prevents duplicate pending requests, and scopes the student list', async () => {
    const submitted = await request(f.sara);
    assert.equal(submitted.status, 201);
    assert.equal(submitted.body.request.status, 'Pending');
    assert.equal(submitted.body.request.course.code, course.code);
    assert.equal((await request(f.sara)).status, 409);
    const ownRequests = await app.call('GET', '/advising/drop-requests/mine', f.sara);
    assert.equal(ownRequests.status, 200);
    assert.deepEqual(ownRequests.body.requests.map(item => [item.courseId, item.status]), [[String(course._id), 'Pending']]);
    assert.equal((await app.call('GET', '/advising/drop-requests/mine', f.nour)).status, 403);
    assert.equal((await app.call('POST', '/advising/request-drop', f.nour, {
      courseId: String(course._id), termId: String(f.schedule.term), reason: 'Normal students cannot drop here.',
    })).status, 403);
  });

  it('limits advisor review to assigned students and saves one final decision', async () => {
    const submitted = await request(f.sara);
    const offering = await CourseOffering.create({
      course: course._id,
      term: f.schedule.term,
      academicYear: '2026/2027',
      season: 'Winter',
      isPublished: true,
      slots: ['lecture', 'tutorial', 'lab'].map((componentType, index) => ({
        componentType,
        groupNumber: '1',
        tutorialNumber: componentType === 'lecture' ? undefined : 'T1',
        day: ['Sunday', 'Monday', 'Tuesday'][index],
        startTime: '10:00',
        endTime: '11:00',
        room: `A10${index}`,
        maxCapacity: 10,
        assignedStudentCount: 1,
        remainingCapacity: 9,
      })),
    });
    await Schedule.updateOne({ _id: f.schedule._id }, {
      assignedSlots: offering.slots.map(slot => ({
        course: course._id,
        courseOffering: offering._id,
        slotId: slot._id,
        componentType: slot.componentType,
        groupNumber: slot.groupNumber,
        tutorialNumber: slot.tutorialNumber,
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
        room: slot.room,
        capacityReserved: true,
      })),
      totalRegisteredHours: 6,
      remainingCreditHours: 28,
    });
    const otherAdvisor = await f.makeUser({
      fullName: 'Other Advisor', email: 'other@guc.edu.eg', role: 'Advisor', isAdvisingActive: true,
    });
    const list = await app.call('GET', '/advising/drop-requests', f.alice);
    assert.equal(list.status, 200);
    assert.equal(list.body.items.length, 1);
    const id = list.body.items[0].id;
    assert.equal((await app.call('GET', '/advising/drop-requests', otherAdvisor)).body.items.length, 0);
    assert.equal((await app.call('PATCH', `/advising/drop-requests/${id}`, otherAdvisor, { status: 'Approved' })).status, 403);

    const decision = await app.call('PATCH', `/advising/drop-requests/${id}`, f.alice, { status: 'Approved' });
    assert.equal(decision.status, 200);
    assert.equal(decision.body.request.status, 'Approved');
    const updatedSchedule = await Schedule.findById(f.schedule._id);
    assert.equal(updatedSchedule.status, 'Ready for Student Review');
    assert.equal(updatedSchedule.selectedCourses.length, 0);
    assert.equal(updatedSchedule.assignedSlots.length, 0);
    assert.equal(updatedSchedule.totalRegisteredHours, 0);
    assert.equal(updatedSchedule.remainingCreditHours, 34);
    const studentView = await viewSchedule(f.sara._id, f.sara._id, 'Advising Student');
    assert.equal(studentView.selectedCourses.length, 0);
    assert.equal(studentView.assignedSlots.length, 0);
    const updatedOffering = await CourseOffering.findById(offering._id);
    assert.deepEqual(updatedOffering.slots.map(slot => [slot.assignedStudentCount, slot.remainingCapacity]), [[0, 10], [0, 10], [0, 10]]);
    const notification = await Notification.findOne({
      recipientId: f.sara._id,
      eventKey: `student:courseDropDecision:${id}:1`,
    });
    assert.equal(notification.message, 'Your request to drop CSEN 101 has been approved.');
    assert.equal(decision.body.request.id, String(submitted.body.request.id));
    assert.equal((await app.call('PATCH', `/advising/drop-requests/${id}`, f.alice, { status: 'Rejected' })).status, 409);
    assert.equal((await app.call('PATCH', `/advising/drop-requests/${id}`, f.alice, { status: 'Pending' })).status, 400);
  });

  it('rejects a request without changing its schedule or seat allocations', async () => {
    const submitted = await request(f.sara);
    const decision = await app.call('PATCH', `/advising/drop-requests/${submitted.body.request.id}`, f.alice, { status: 'Rejected' });
    assert.equal(decision.status, 200);
    assert.equal(decision.body.request.status, 'Rejected');
    const schedule = await Schedule.findById(f.schedule._id);
    assert.equal(schedule.selectedCourses.length, 1);
    assert.equal(schedule.status, 'Ready for Student Review');
  });
});
