import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startSlotChangeApp, seedSlotChange } from './helpers/slotChangeApp.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';

let app;
let f; // scenario from seedSlotChange()

before(async () => {
  app = await startSlotChangeApp();
});
after(() => app.stop());
beforeEach(async () => {
  f = await seedSlotChange();
});

const list = (user, query = '') => app.call('GET', `/requests${query}`, user);
const ids = res => res.body.items.map(item => item.id);

describe('Req 43 — list of advising-student slot-change requests', () => {
  it('shows a Coordinator every advising student request, newest first', async () => {
    const res = await list(f.coord);
    assert.equal(res.status, 200);
    assert.equal(res.body.total, 4);
    assert.deepEqual(ids(res), [f.s4, f.s3, f.s2, f.s1].map(s => String(s.request._id)));
  });

  it('shows an Advisor only the requests of their currently assigned students', async () => {
    assert.deepEqual(ids(await list(f.advisorA)).sort(), [f.s1, f.s2].map(s => String(s.request._id)).sort());
    assert.deepEqual(ids(await list(f.advisorB)), [String(f.s3.request._id)]);
  });

  it('moves requests to the new advisor when the student is reassigned', async () => {
    await f.s1.student.updateOne({ assignedAdvisor: f.advisorB._id });
    assert.deepEqual(ids(await list(f.advisorA)), [String(f.s2.request._id)]);
    assert.equal((await list(f.advisorB)).body.total, 2);
  });

  it('presents student, advisor, course and slot details for each row', async () => {
    const [row] = (await list(f.advisorB)).body.items;
    assert.equal(row.status, 'Pending');
    assert.equal(row.student.fullName, 'Tarek Student');
    assert.equal(row.student.studentId, '64-10003');
    assert.equal(row.advisor.email, 'bob@guc.edu.eg');
    assert.equal(row.course.code, 'CSEN 301');
    assert.equal(row.componentType, 'tutorial');
    assert.equal(row.currentSlot.day, 'Tuesday');
    assert.equal(row.currentSlot.groupNumber, '1');
    assert.equal(row.preferenceNote, 'Prefer a different day (Tarek Student)');
  });

  it('paginates', async () => {
    const page2 = await list(f.coord, '?limit=3&page=2');
    assert.equal(page2.body.items.length, 1);
    assert.equal(page2.body.total, 4);
    assert.equal((await list(f.coord, '?limit=0')).status, 400);
  });

  it('is restricted to Advisors and Coordinators', async () => {
    assert.equal((await list(f.admin)).status, 403);
    assert.equal((await list(f.s1.student)).status, 403);
    assert.equal((await list(f.normal)).status, 403);
    assert.equal((await list()).status, 401);
  });
});

describe('Req 44 — search by student ID, student name or course code', () => {
  it('finds requests by student ID, partial name or course code', async () => {
    assert.deepEqual(ids(await list(f.coord, '?search=64-10003')), [String(f.s3.request._id)]);
    assert.deepEqual(ids(await list(f.coord, '?search=salma')), [String(f.s2.request._id)]);
    assert.equal((await list(f.coord, '?search=CSEN%20301')).body.total, 4);
    assert.equal((await list(f.coord, '?search=math')).body.total, 0, 'course names are not searched');
  });

  it('only searches inside the Advisor scope', async () => {
    assert.equal((await list(f.advisorA, '?search=Tarek')).body.total, 0);
    assert.equal((await list(f.advisorB, '?search=Tarek')).body.total, 1);
  });

  it('treats regex characters literally and rejects oversized input', async () => {
    assert.equal((await list(f.coord, '?search=.*')).body.total, 0);
    assert.equal((await list(f.coord, '?search=%5B')).status, 200);
    assert.equal((await list(f.coord, `?search=${'a'.repeat(201)}`)).status, 400);
  });
});

describe('Req 45 — filter by status, advisor, course and submission date', () => {
  it('filters by status and rejects unknown statuses', async () => {
    await SlotChangeRequest.updateOne({ _id: f.s1.request._id }, { status: 'Withdrawn' });
    assert.deepEqual(ids(await list(f.coord, '?status=Withdrawn')), [String(f.s1.request._id)]);
    assert.equal((await list(f.coord, '?status=Pending')).body.total, 3);
    assert.equal((await list(f.coord, '?status=Done')).status, 400);
  });

  it('lets a Coordinator filter by advisor, including students without one', async () => {
    assert.equal((await list(f.coord, `?advisorId=${f.advisorA._id}`)).body.total, 2);
    assert.deepEqual(ids(await list(f.coord, `?advisorId=${f.advisorB._id}`)), [String(f.s3.request._id)]);
    assert.deepEqual(ids(await list(f.coord, '?advisorId=unassigned')), [String(f.s4.request._id)]);
    assert.equal((await list(f.coord, '?advisorId=bad')).status, 400);
  });

  it('does not let an Advisor widen their scope with the advisor filter', async () => {
    assert.equal((await list(f.advisorA, `?advisorId=${f.advisorB._id}`)).body.total, 2);
  });

  it('filters by course', async () => {
    assert.equal((await list(f.coord, `?courseId=${f.csen._id}`)).body.total, 4);
    assert.equal((await list(f.coord, `?courseId=${f.math._id}`)).body.total, 0);
  });

  it('filters by submission date using inclusive UTC days', async () => {
    const set = (request, iso) => SlotChangeRequest.collection.updateOne({ _id: request._id }, { $set: { createdAt: new Date(iso) } });
    await set(f.s1.request, '2026-01-10T23:59:59.000Z');
    await set(f.s2.request, '2026-01-11T00:00:00.000Z');
    await set(f.s3.request, '2026-01-12T12:00:00.000Z');
    await set(f.s4.request, '2026-02-01T00:00:00.000Z');
    assert.deepEqual(ids(await list(f.coord, '?submittedFrom=2026-01-11&submittedTo=2026-01-12')).sort(),
      [f.s2, f.s3].map(s => String(s.request._id)).sort());
    assert.deepEqual(ids(await list(f.coord, '?submittedTo=2026-01-10')), [String(f.s1.request._id)]);
    assert.equal((await list(f.coord, '?submittedFrom=2026-03-01&submittedTo=2026-01-01')).status, 400);
    assert.equal((await list(f.coord, '?submittedFrom=yesterday')).status, 400);
  });

  it('combines search and filters', async () => {
    assert.equal((await list(f.coord, `?search=Student&status=Pending&advisorId=${f.advisorA._id}&courseId=${f.csen._id}`)).body.total, 2);
    assert.equal((await list(f.coord, `?search=Tarek&advisorId=${f.advisorA._id}`)).body.total, 0);
  });

  it('offers filter choices limited to the caller\'s scope', async () => {
    const coord = (await app.call('GET', '/requests/filter-options', f.coord)).body;
    assert.deepEqual(coord.statuses, ['Pending', 'Approved', 'Rejected', 'Withdrawn']);
    assert.deepEqual(coord.courses.map(c => c.code), ['CSEN 301']);
    assert.deepEqual(coord.advisors.map(a => a.email), ['alice@guc.edu.eg', 'bob@guc.edu.eg']);
    const advisor = (await app.call('GET', '/requests/filter-options', f.advisorA)).body;
    assert.deepEqual(advisor.advisors, [], 'advisors do not get the advisor filter');
    assert.equal((await app.call('GET', '/requests/filter-options', f.s1.student)).status, 403);
  });
});

describe('Req 46 — open the details of a selected request', () => {
  it('returns the request and its schedule state', async () => {
    const res = await app.call('GET', `/requests/${f.s1.request._id}`, f.advisorA);
    assert.equal(res.status, 200);
    assert.equal(res.body.request.student.fullName, 'Sara Student');
    assert.equal(res.body.request.currentSlot.day, 'Monday');
    assert.equal(res.body.schedule.status, 'Ready for Student Review');
    assert.equal(res.body.schedule.version, 2);
  });

  it('lets a Coordinator open any request, including students without an advisor', async () => {
    assert.equal((await app.call('GET', `/requests/${f.s4.request._id}`, f.coord)).status, 200);
    assert.equal((await app.call('GET', `/requests/${f.s3.request._id}`, f.coord)).status, 200);
  });

  it('hides requests of other advisors\' students behind a 404', async () => {
    assert.equal((await app.call('GET', `/requests/${f.s3.request._id}`, f.advisorA)).status, 404);
    assert.equal((await app.call('GET', `/requests/${f.s4.request._id}`, f.advisorA)).status, 404);
  });

  it('rejects malformed and unknown ids, and non-staff users', async () => {
    assert.equal((await app.call('GET', '/requests/nope', f.coord)).status, 400);
    assert.equal((await app.call('GET', '/requests/64b7f0f0f0f0f0f0f0f0f0f0', f.coord)).status, 404);
    assert.equal((await app.call('GET', `/requests/${f.s1.request._id}`, f.s1.student)).status, 403);
    assert.equal((await app.call('GET', `/requests/${f.s1.request._id}`)).status, 401);
  });
});

describe('Req 47 — compare the current slot with the alternatives', () => {
  const compare = (user, request) => app.call('GET', `/requests/${request._id}/comparison`, user);
  const byGroup = (res, number) => res.body.alternatives.find(item => item.tutorialNumber === number);

  it('shows the current slot with its seats beside every other slot of the same type', async () => {
    const res = await compare(f.advisorA, f.s1.request);
    assert.equal(res.status, 200);
    assert.equal(res.body.stale, false);
    assert.equal(res.body.course.code, 'CSEN 301');
    assert.equal(res.body.schedule.version, 2);
    assert.equal(res.body.current.tutorialNumber, 'T1');
    assert.equal(res.body.current.day, 'Monday');
    assert.deepEqual([res.body.current.maxCapacity, res.body.current.assignedStudentCount, res.body.current.remainingCapacity], [4, 3, 1]);
    assert.deepEqual(res.body.alternatives.map(item => item.tutorialNumber), ['T2', 'T3', 'T4'], 'sorted by day, current slot and lectures excluded');
  });

  it('marks a slot with free seats and no clash as a valid replacement', async () => {
    const t2 = byGroup(await compare(f.coord, f.s1.request), 'T2');
    assert.equal(t2.eligible, true);
    assert.equal(t2.hasSeats, true);
    assert.equal(t2.remainingCapacity, 1);
    assert.deepEqual(t2.clashes, []);
    assert.deepEqual(t2.reasons, []);
  });

  it("flags a timetable clash with another course in the student's schedule", async () => {
    const t3 = byGroup(await compare(f.coord, f.s1.request), 'T3');
    assert.equal(t3.hasSeats, true);
    assert.equal(t3.eligible, false);
    assert.equal(t3.clashes.length, 1);
    assert.equal(t3.clashes[0].courseCode, 'MATH 203');
    assert.equal(t3.clashes[0].day, 'Wednesday');
    assert.deepEqual(t3.reasons.map(reason => reason.code), ['clash']);
  });

  it('flags a full slot', async () => {
    const t4 = byGroup(await compare(f.coord, f.s1.request), 'T4');
    assert.equal(t4.hasSeats, false);
    assert.equal(t4.eligible, false);
    assert.deepEqual(t4.reasons.map(reason => reason.code), ['full']);
  });

  it('does not count the slot being replaced as a clash', async () => {
    // Overlaps only the student's current tutorial (Monday 10:00-11:30), which would be vacated by the move.
    await CourseOffering.updateOne({ _id: f.csenOffering._id }, { $push: { slots: {
      componentType: 'tutorial', major: 'Both', groupNumber: '1', tutorialNumber: 'T5', day: 'Monday', startTime: '10:30', endTime: '12:00',
      room: 'B205', maxCapacity: 5, assignedStudentCount: 0, remainingCapacity: 5 } } });
    const t5 = byGroup(await compare(f.coord, f.s1.request), 'T5');
    assert.equal(t5.eligible, true);
    assert.deepEqual(t5.clashes, []);
  });

  it("excludes slots closed to the student's major, unpublished offerings and inconsistent capacities", async () => {
    await CourseOffering.updateOne({ _id: f.csenOffering._id, 'slots._id': f.tutorial('T2')._id }, { $set: { 'slots.$.major': 'DMET' } });
    await CourseOffering.updateOne({ _id: f.csenOffering._id, 'slots._id': f.tutorial('T3')._id }, { $set: { 'slots.$.remainingCapacity': 99 } });
    const res = await compare(f.coord, f.s1.request);
    assert.deepEqual(byGroup(res, 'T2').reasons.map(reason => reason.code), ['major']);
    assert.ok(byGroup(res, 'T3').reasons.some(reason => reason.code === 'inconsistent'));
    assert.equal(byGroup(res, 'T3').eligible, false);

    await CourseOffering.updateOne({ _id: f.csenOffering._id }, { isPublished: false });
    assert.ok((await compare(f.coord, f.s1.request)).body.alternatives.every(item => item.reasons.some(reason => reason.code === 'unpublished')));
  });

  it("reports a stale request when the student's assigned slot has changed since submission", async () => {
    const schedule = await Schedule.findById(f.s1.schedule._id);
    schedule.assignedSlots.find(slot => slot.componentType === 'tutorial').slotId = f.tutorial('T2')._id;
    await schedule.save();
    const res = await compare(f.coord, f.s1.request);
    assert.equal(res.status, 200);
    assert.equal(res.body.stale, true);
    assert.equal(res.body.current, null);
    assert.deepEqual(res.body.alternatives, []);
    assert.match(res.body.staleReason, /changed since this request was submitted/);
  });

  it('only compares pending requests', async () => {
    await SlotChangeRequest.updateOne({ _id: f.s1.request._id }, { status: 'Withdrawn' });
    const res = await compare(f.coord, f.s1.request);
    assert.equal(res.status, 409);
    assert.match(res.body.message, /already withdrawn/);
  });

  it('follows the same visibility rules as the list', async () => {
    assert.equal((await compare(f.advisorA, f.s3.request)).status, 404, "another advisor's student");
    assert.equal((await compare(f.coord, f.s4.request)).status, 200, 'coordinator sees unassigned students');
    assert.equal((await compare(f.s1.student, f.s1.request)).status, 403);
    assert.equal((await compare(null, f.s1.request)).status, 401);
    assert.equal((await app.call('GET', '/requests/nope/comparison', f.coord)).status, 400);
  });
});
