import { describe, it, before, after, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { startSlotChangeApp, seedSlotChange } from './helpers/slotChangeApp.js';
import { listMySlotChangeRequests } from '../services/studentSlotChangeService.js';
import AcademicTerm from '../models/AcademicTerm.js';
import ActivityLog from '../models/ActivityLog.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import Notification from '../models/Notification.js';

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

it('student status buttons filter before pagination without exposing other students or changing request details', async () => {
  const original = f.s1.request.toObject();
  const extra = [];
  for (const status of ['Approved', 'Rejected', 'Withdrawn']) for (let n = 0; n < (status === 'Approved' ? 3 : 1); n++) {
    const row = { ...original, status, responseNote: status + ' response', createdAt: new Date(Date.now() + n * 1000) };
    delete row._id; extra.push(row);
  }
  await SlotChangeRequest.insertMany(extra);
  const all = await listMySlotChangeRequests(f.s1.student, {});
  for (const status of ['Pending', 'Approved', 'Rejected', 'Withdrawn']) {
    const response = await listMySlotChangeRequests(f.s1.student, { status, page: '1', limit: '2' });
    const expected = all.items.filter(row => row.status === status);
    assert.equal(response.total, expected.length);
    assert.deepEqual(response.items, expected.slice(0, 2));
    if (status === 'Approved') {
      const second = await listMySlotChangeRequests(f.s1.student, { status, page: '2', limit: '2' });
      assert.deepEqual(second.items, expected.slice(2, 4));
    }
  }
  await assert.rejects(listMySlotChangeRequests(f.s1.student, { status: 'Open' }), /Invalid slot-change request status/);
  assert.equal((await listMySlotChangeRequests(f.s2.student, { status: 'Approved' })).total, 0);
});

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

  it('filters by submission date using inclusive Cairo days', async () => {
    const set = (request, iso) => SlotChangeRequest.collection.updateOne({ _id: request._id }, { $set: { createdAt: new Date(iso) } });
    await set(f.s1.request, '2026-01-10T21:59:59.999Z');
    await set(f.s2.request, '2026-01-10T22:00:00.000Z');
    await set(f.s3.request, '2026-01-12T12:00:00.000Z');
    await set(f.s4.request, '2026-02-01T00:00:00.000Z');
    assert.deepEqual(ids(await list(f.coord, '?submittedFrom=2026-01-11&submittedTo=2026-01-12')).sort(),
      [f.s2, f.s3].map(s => String(s.request._id)).sort());
    assert.deepEqual(ids(await list(f.coord, '?submittedTo=2026-01-10')), [String(f.s1.request._id)]);
    assert.deepEqual(ids(await list(f.coord, '?submittedFrom=2026-01-11&submittedTo=2026-01-11')), [String(f.s2.request._id)]);
    assert.deepEqual(ids(await list(f.advisorA, '?submittedFrom=2026-01-11&submittedTo=2026-01-11')), [String(f.s2.request._id)]);
    assert.equal((await list(f.coord, '?submittedFrom=2026-03-01&submittedTo=2026-01-01')).status, 400);
    assert.equal((await list(f.coord, '?submittedFrom=yesterday')).status, 400);
    assert.equal((await list(f.coord, '?submittedFrom=2026-02-30')).status, 400);
  });

  it('excludes a request displayed on 27 November when filtering for 26 November', async () => {
    for (const [scenario, iso] of [[f.s1, '2026-11-26T19:25:00.000Z'], [f.s2, '2026-11-26T22:40:00.000Z'],
      [f.s3, '2026-12-01T00:00:00.000Z'], [f.s4, '2026-12-01T00:00:00.000Z']]) {
      await SlotChangeRequest.collection.updateOne({ _id: scenario.request._id }, { $set: { createdAt: new Date(iso) } });
    }
    for (const actor of [f.coord, f.advisorA]) {
      assert.deepEqual(ids(await list(actor, '?submittedFrom=2026-11-26&submittedTo=2026-11-26')), [String(f.s1.request._id)]);
      assert.deepEqual(ids(await list(actor, '?submittedFrom=2026-11-27&submittedTo=2026-11-27')), [String(f.s2.request._id)]);
    }
  });

  it('uses Cairo daylight-saving time for summer submission dates', async () => {
    for (const [scenario, iso] of [[f.s1, '2026-05-31T20:59:59.999Z'], [f.s2, '2026-05-31T21:00:00.000Z'],
      [f.s3, '2026-06-01T20:59:59.999Z'], [f.s4, '2026-06-01T21:00:00.000Z']]) {
      await SlotChangeRequest.collection.updateOne({ _id: scenario.request._id }, { $set: { createdAt: new Date(iso) } });
    }
    assert.deepEqual(ids(await list(f.coord, '?submittedFrom=2026-06-01&submittedTo=2026-06-01')).sort(), [f.s2, f.s3].map(s => String(s.request._id)).sort());
    assert.deepEqual(ids(await list(f.advisorA, '?submittedFrom=2026-06-01&submittedTo=2026-06-01')), [String(f.s2.request._id)]);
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

/* Everything a decision must leave untouched (or changed together) in the database. */
async function snapshot(f) {
  const offering = await CourseOffering.findById(f.csenOffering._id).lean();
  return {
    seats: Object.fromEntries(offering.slots.map(slot => [slot.tutorialNumber ?? 'L', [slot.assignedStudentCount, slot.remainingCapacity]])),
    schedules: Object.fromEntries(await Promise.all([f.s1, f.s2, f.s3].map(async entry => {
      const schedule = await Schedule.findById(entry.schedule._id).lean();
      return [String(entry.schedule._id), { version: schedule.version, status: schedule.status,
        tutorial: schedule.assignedSlots.find(slot => slot.componentType === 'tutorial').slotId.toString() }];
    }))),
    requests: Object.fromEntries((await SlotChangeRequest.find().lean()).map(request => [String(request._id), request.status])),
    logs: await ActivityLog.countDocuments(),
  };
}

describe('Req 48 — approve or reject a request', () => {
  const decide = (user, request, body) => app.call('POST', `/requests/${request._id}/decision`, user, body);
  const approve = (user, entry, tutorialNumber, extra = {}) => decide(user, entry.request, {
    decision: 'Approved', replacementSlotId: String(f.tutorial(tutorialNumber)._id), expectedScheduleVersion: 2, ...extra });
  afterEach(() => mock.restoreAll());

  describe('rejecting', () => {
    it('closes the request with the staff member and note, leaving the schedule and seats alone', async () => {
      const before = await snapshot(f);
      const res = await decide(f.advisorA, f.s1.request, { decision: 'Rejected', responseNote: '  Tutorial groups are balanced.  ' });
      assert.equal(res.status, 200);
      assert.equal(res.body.request.status, 'Rejected');
      assert.equal(res.body.request.responseNote, 'Tutorial groups are balanced.');
      assert.equal(res.body.request.resolvedBy.fullName, 'Alice Advisor');
      assert.ok(res.body.request.resolvedAt);
      const after = await snapshot(f);
      assert.deepEqual({ ...after, requests: 0 }, { ...before, requests: 0 });
      assert.equal(after.requests[String(f.s1.request._id)], 'Rejected');
      const notice = await Notification.findOne({ recipientId: f.s1.student._id, category: 'Slot Change' });
      assert.match(notice.message, /rejected/);
      assert.equal(notice.actionLink, '/student/request-slot-change');
    });

    it('accepts a missing note, and still works after the advising deadline', async () => {
      await AcademicTerm.updateOne({ _id: f.term._id }, { advisingDeadline: new Date(Date.now() - 1000) });
      const res = await decide(f.coord, f.s4.request, { decision: 'Rejected' });
      assert.equal(res.status, 200);
      assert.equal(res.body.request.responseNote, '');
    });

    it('only resolves a pending request once', async () => {
      await decide(f.advisorA, f.s1.request, { decision: 'Rejected' });
      assert.equal((await decide(f.advisorA, f.s1.request, { decision: 'Rejected' })).status, 409);
      assert.equal((await approve(f.advisorA, f.s1, 'T2')).status, 409);
    });
  });

  describe('approving', () => {
    it('moves the student, the seat and the schedule together and records the decision', async () => {
      const res = await approve(f.advisorA, f.s1, 'T2', { responseNote: 'Moved to Tuesday.' });
      assert.equal(res.status, 200);
      assert.equal(res.body.request.status, 'Approved');
      assert.equal(res.body.request.approvedReplacementSlot.day, 'Tuesday');
      assert.equal(res.body.request.approvedReplacementSlot.slotId, String(f.tutorial('T2')._id));

      const after = await snapshot(f);
      assert.deepEqual(after.seats.T1, [2, 2], 'a seat is released');
      assert.deepEqual(after.seats.T2, [2, 0], 'and taken');
      assert.deepEqual(after.seats.T3, [0, 5]);
      const schedule = after.schedules[String(f.s1.schedule._id)];
      assert.equal(schedule.tutorial, String(f.tutorial('T2')._id));
      assert.equal(schedule.version, 3);
      assert.equal(schedule.status, 'Ready for Student Review', 'stays review-ready until processed');
      assert.equal(after.schedules[String(f.s2.schedule._id)].tutorial, String(f.tutorial('T1')._id), 'other students are untouched');

      const stored = await Schedule.findById(f.s1.schedule._id).lean();
      const tutorial = stored.assignedSlots.find(slot => slot.componentType === 'tutorial');
      assert.deepEqual([tutorial.day, tutorial.startTime, tutorial.endTime, tutorial.room, tutorial.tutorialNumber], ['Tuesday', '10:00', '11:30', 'B202', 'T2']);
      assert.equal(stored.assignedSlots.length, 3);
      const notice = await Notification.findOne({ recipientId: f.s1.student._id, category: 'Slot Change' });
      assert.match(notice.message, /approved/);
      assert.equal(await Notification.countDocuments({ category: 'Slot Change' }), 1);
      assert.deepEqual(stored.assignedSlots.filter(slot => slot.componentType !== 'tutorial').map(slot => slot.day).sort(), ['Sunday', 'Wednesday']);
    });

    it('preserves what the student submitted and writes the audit trail', async () => {
      await approve(f.advisorA, f.s1, 'T2');
      const stored = await SlotChangeRequest.findById(f.s1.request._id).lean();
      assert.equal(String(stored.student), String(f.s1.student._id));
      assert.equal(stored.preferenceNote, 'Prefer a different day (Sara Student)');
      assert.equal(stored.currentSlot.day, 'Monday', 'the slot at submission is kept');
      assert.equal(String(stored.resolvedBy), String(f.advisorA._id));

      const log = await ActivityLog.findOne({ action: 'Slot Change Approved' }).lean();
      assert.equal(log.studentId, '64-10001');
      assert.equal(log.scheduleVersion, 3);
      assert.equal(log.staffEmail, 'alice@guc.edu.eg');
      assert.equal(log.metadata.from.day, 'Monday');
      assert.equal(log.metadata.to.day, 'Tuesday');
    });

    it('is shown correctly by the student-side view (Req 41)', async () => {
      await approve(f.coord, f.s1, 'T2', { responseNote: 'Moved to Tuesday.' });
      const { items } = await listMySlotChangeRequests(f.s1.student, {});
      assert.equal(items[0].status, 'Approved');
      assert.equal(items[0].responseNote, 'Moved to Tuesday.');
      assert.equal(items[0].resolvedBy.fullName, 'Cora Coordinator');
      assert.equal(items[0].approvedReplacementSlot.day, 'Tuesday');
      assert.equal(items[0].approvedReplacementSlot.slotId, String(f.tutorial('T2')._id));
    });

    it('refuses slots the comparison marks unavailable, without changing anything', async () => {
      const before = await snapshot(f);
      assert.equal((await approve(f.advisorA, f.s1, 'T4')).status, 409, 'full');
      const clash = await approve(f.advisorA, f.s1, 'T3');
      assert.equal(clash.status, 409);
      assert.match(clash.body.message, /Clashes with MATH 203/);
      assert.equal((await approve(f.advisorA, f.s1, 'T1')).status, 409, 'the current slot');
      assert.deepEqual(await snapshot(f), before);
    });

    it('rejects malformed or foreign replacement slots and a missing schedule version', async () => {
      const send = body => decide(f.advisorA, f.s1.request, { decision: 'Approved', expectedScheduleVersion: 2, ...body });
      const t2 = String(f.tutorial('T2')._id);
      assert.equal((await send({})).status, 400, 'no replacement slot');
      assert.equal((await send({ replacementSlotId: 'nope' })).status, 400);
      assert.equal((await send({ replacementSlotId: String(f.mathLecture._id) })).status, 400, 'slot of another offering');
      assert.equal((await decide(f.advisorA, f.s1.request, { decision: 'Approved', replacementSlotId: t2 })).status, 400, 'no version');
      assert.equal((await decide(f.advisorA, f.s1.request, { decision: 'Maybe' })).status, 400);
      assert.equal((await send({ replacementSlotId: t2, extra: true })).status, 400, 'unknown field');
      assert.equal((await send({ replacementSlotId: t2, responseNote: 'x'.repeat(2001) })).status, 400);
    });

    it('refuses a stale schedule version, a schedule that is not review-ready, and a closed advising period', async () => {
      const before = await snapshot(f);
      assert.equal((await approve(f.advisorA, f.s1, 'T2', { expectedScheduleVersion: 1 })).status, 409);

      await Schedule.updateOne({ _id: f.s1.schedule._id }, { status: 'Draft' });
      const draft = await approve(f.advisorA, f.s1, 'T2');
      assert.equal(draft.status, 409);
      assert.match(draft.body.message, /Ready for Student Review/);
      await Schedule.updateOne({ _id: f.s1.schedule._id }, { status: 'Ready for Student Review' });

      await AcademicTerm.updateOne({ _id: f.term._id }, { advisingDeadline: new Date(Date.now() - 1000) });
      const late = await approve(f.advisorA, f.s1, 'T2');
      assert.equal(late.status, 409);
      assert.match(late.body.message, /advising deadline has passed/);
      assert.deepEqual(await snapshot(f), before);
    });

    it('refuses an unpublished offering and a request whose assigned slot has since changed', async () => {
      await CourseOffering.updateOne({ _id: f.csenOffering._id }, { isPublished: false });
      assert.equal((await approve(f.advisorA, f.s1, 'T2')).status, 409);
      await CourseOffering.updateOne({ _id: f.csenOffering._id }, { isPublished: true });

      const schedule = await Schedule.findById(f.s2.schedule._id);
      schedule.assignedSlots.find(slot => slot.componentType === 'tutorial').slotId = f.tutorial('T2')._id;
      await schedule.save();
      const stale = await approve(f.advisorA, f.s2, 'T3');
      assert.equal(stale.status, 409);
      assert.match(stale.body.message, /assigned slot has changed/);
    });

    it('lets only one of two competing approvals take the last seat', async () => {
      // s1 and s2 both want T2, which has exactly one seat left.
      const results = await Promise.all([approve(f.advisorA, f.s1, 'T2'), approve(f.advisorA, f.s2, 'T2')]);
      assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
      const after = await snapshot(f);
      assert.deepEqual(after.seats.T2, [2, 0], 'never over-booked');
      assert.deepEqual(after.seats.T1, [2, 2], 'only one seat was released');
      assert.equal(Object.values(after.requests).filter(status => status === 'Approved').length, 1);
      assert.equal(await ActivityLog.countDocuments({ action: 'Slot Change Approved' }), 1);
    });

    it('applies a double-submitted approval only once', async () => {
      const results = await Promise.all([approve(f.advisorA, f.s1, 'T2'), approve(f.advisorA, f.s1, 'T2')]);
      assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
      assert.deepEqual((await snapshot(f)).seats.T2, [2, 0]);
      assert.equal((await Schedule.findById(f.s1.schedule._id)).version, 3);
    });

    it('is all-or-nothing: a failure after the seat moved leaves no partial change', async () => {
      const before = await snapshot(f);
      mock.method(console, 'error', () => {});
      mock.method(ActivityLog, 'create', async () => { throw new Error('audit write failed'); });
      const res = await approve(f.advisorA, f.s1, 'T2');
      mock.restoreAll();
      assert.equal(res.status, 500);
      assert.deepEqual(await snapshot(f), before);
    });

    it('follows the list visibility rules', async () => {
      assert.equal((await approve(f.advisorA, f.s3, 'T3')).status, 404, "another advisor's student");
      assert.equal((await decide(f.advisorA, f.s3.request, { decision: 'Rejected' })).status, 404);
      assert.equal((await approve(f.coord, f.s4, 'T2')).status, 200, 'a coordinator may decide for students without an advisor');
      assert.equal((await approve(f.s1.student, f.s1, 'T2')).status, 403);
      assert.equal((await approve(f.admin, f.s1, 'T2')).status, 403);
      assert.equal((await approve(null, f.s1, 'T2')).status, 401);
    });
  });

  describe('decision availability in the details', () => {
    const decision = async user => (await app.call('GET', `/requests/${f.s1.request._id}`, user)).body.decision;

    it('allows both decisions for a pending request on a review-ready schedule', async () => {
      assert.deepEqual(await decision(f.advisorA), { canReject: true, canApprove: true, approveBlockedReason: null });
    });

    it('explains why approval is blocked while rejection stays possible', async () => {
      await Schedule.updateOne({ _id: f.s1.schedule._id }, { status: 'Draft' });
      const blocked = await decision(f.coord);
      assert.equal(blocked.canReject, true);
      assert.equal(blocked.canApprove, false);
      assert.match(blocked.approveBlockedReason, /Ready for Student Review/);
      await Schedule.collection.updateOne({ _id: f.s1.schedule._id }, { $set: { status: 'Ready for Student Review' } });
      await AcademicTerm.updateOne({ _id: f.term._id }, { advisingDeadline: new Date(Date.now() - 1000) });
      assert.match((await decision(f.coord)).approveBlockedReason, /advising deadline has passed/);
    });

    it('allows neither once the request is resolved', async () => {
      await decide(f.advisorA, f.s1.request, { decision: 'Rejected' });
      assert.deepEqual(await decision(f.advisorA), { canReject: false, canApprove: false, approveBlockedReason: 'This request is already rejected.' });
    });
  });
});

describe('Req 42 — a student withdraws a pending request', () => {
  const withdraw = (user, request) => app.call('POST', `/requests/${request._id}/withdraw`, user);

  it("withdraws the student's own pending request without touching the schedule or seats", async () => {
    const before = await snapshot(f);
    const res = await withdraw(f.s1.student, f.s1.request);
    assert.equal(res.status, 200);
    assert.equal(res.body.request.status, 'Withdrawn');
    const after = await snapshot(f);
    assert.equal(after.requests[String(f.s1.request._id)], 'Withdrawn');
    assert.deepEqual({ ...after, requests: 0 }, { ...before, requests: 0 });
  });

  it('is shown as withdrawn to the student (Req 41) and to staff', async () => {
    await withdraw(f.s1.student, f.s1.request);
    assert.equal((await listMySlotChangeRequests(f.s1.student, {})).items[0].status, 'Withdrawn');
    assert.deepEqual((await app.call('GET', '/requests?status=Withdrawn', f.advisorA)).body.items.map(item => item.id), [String(f.s1.request._id)]);
    assert.equal((await app.call('GET', `/requests/${f.s1.request._id}/comparison`, f.advisorA)).status, 409);
  });

  it('cannot then be approved or rejected by staff', async () => {
    await withdraw(f.s1.student, f.s1.request);
    const body = { decision: 'Approved', replacementSlotId: String(f.tutorial('T2')._id), expectedScheduleVersion: 2 };
    assert.equal((await app.call('POST', `/requests/${f.s1.request._id}/decision`, f.advisorA, body)).status, 409);
    assert.equal((await app.call('POST', `/requests/${f.s1.request._id}/decision`, f.advisorA, { decision: 'Rejected' })).status, 409);
  });

  it('only withdraws a Pending request', async () => {
    await SlotChangeRequest.updateOne({ _id: f.s1.request._id }, { status: 'Rejected' });
    const rejected = await withdraw(f.s1.student, f.s1.request);
    assert.equal(rejected.status, 409);
    assert.match(rejected.body.message, /already rejected/);
    await withdraw(f.s2.student, f.s2.request);
    assert.match((await withdraw(f.s2.student, f.s2.request)).body.message, /already withdrawn/);
    await SlotChangeRequest.updateOne({ _id: f.s3.request._id }, { status: 'Approved' });
    assert.match((await withdraw(f.s3.student, f.s3.request)).body.message, /already approved/);
  });

  it('is still possible after the advising deadline', async () => {
    await AcademicTerm.updateOne({ _id: f.term._id }, { advisingDeadline: new Date(Date.now() - 1000) });
    assert.equal((await withdraw(f.s1.student, f.s1.request)).status, 200);
  });

  it("only ever withdraws the signed-in student's own requests", async () => {
    assert.equal((await withdraw(f.s2.student, f.s1.request)).status, 404, "someone else's request");
    assert.equal((await SlotChangeRequest.findById(f.s1.request._id)).status, 'Pending');
    assert.equal((await withdraw(f.advisorA, f.s1.request)).status, 403);
    assert.equal((await withdraw(f.coord, f.s1.request)).status, 403);
    assert.equal((await withdraw(f.normal, f.s1.request)).status, 403);
    assert.equal((await withdraw(null, f.s1.request)).status, 401);
    assert.equal((await app.call('POST', '/requests/nope/withdraw', f.s1.student)).status, 400);
    assert.equal((await app.call('POST', '/requests/64b7f0f0f0f0f0f0f0f0f0f0/withdraw', f.s1.student)).status, 404);
  });
});
