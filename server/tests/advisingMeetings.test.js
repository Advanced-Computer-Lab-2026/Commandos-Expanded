import { after, afterEach, before, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import meetingRoutes from '../routes/advisingMeetingRoutes.js';
import chatRoutes from '../routes/advisingChatRoutes.js';
import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Notification from '../models/Notification.js';
import { AdvisingMeeting, AdvisingNote, MeetingSlot, MeetingReminder } from '../models/AdvisingMeeting.js';
import { ChatMessage, ChatThread } from '../models/AdvisingChat.js';
import { bookMeeting, cancelMeeting, publishOfficeHours, recordMeetingOutcome, rescheduleMeeting } from '../services/advisingMeetingService.js';
import { addAdvisor, assignAdvisor, removeAdvisor } from '../services/advisorManagementService.js';
import { runMeetingReminders, sendMeetingReminderEmail } from '../services/meetingReminderService.js';
import { meetingDate, responseHoursWithoutFriday, HOUR } from '../utils/meetingRules.js';

let database, server, base, f;
const oldSecret = process.env.JWT_SECRET;
const oldEmailAllowlist = process.env.EMAIL_RECIPIENT_ALLOWLIST;
const id = value => String(value?._id ?? value);
const future = (hours = 48) => new Date(Date.now() + hours * HOUR).toISOString();
const person = (name, role, extra = {}) => User.create({ fullName: name, role, email: `${name.toLowerCase()}@${role.includes('Student') ? 'student.' : ''}guc.edu.eg`, password: 'test-only', ...extra });
before(async () => {
  process.env.JWT_SECRET = 'meeting-tests-only';
  process.env.EMAIL_RECIPIENT_ALLOWLIST = '';
  database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(database.getUri());
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  const app = express(); app.use(express.json()); app.use('/meetings', meetingRoutes); app.use('/chat', chatRoutes);
  app.use((error, req, res, next) => { if (error.status === undefined) console.error(error); res.status(error.status || 500).json({ message: error.message }); });
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map(collection => collection.deleteMany({})));
  const [advisor, other, student, second, normal, coordinator, admin] = await Promise.all([
    person('Advisor', 'Advisor'), person('Other', 'Advisor'), person('Student', 'Advising Student', { studentId: '64-10001' }),
    person('Second', 'Advising Student', { studentId: '64-10002' }), person('Normal', 'Normal Student'), person('Coordinator', 'Coordinator'), person('Admin', 'Administrator'),
  ]);
  await User.updateMany({ _id: { $in: [student._id, second._id] } }, { $set: { assignedAdvisor: advisor._id } });
  const now = Date.now(), day = 86400000;
  const term = await AcademicTerm.create({ name: 'Meeting QA term', isCurrent: true, academicYear: '2026/2027', season: 'Winter',
    termStartDate: new Date(now - 30 * day), termEndDate: new Date(now + 90 * day), teachingStartDate: new Date(now - 20 * day), teachingEndDate: new Date(now + 80 * day),
    advisingDeadline: new Date(now + 30 * day), normalStudentSwapDeadline: new Date(now + 30 * day) });
  f = { advisor, other, student, second, normal, coordinator, admin, term };
});
afterEach(() => mock.restoreAll());
after(async () => {
  await new Promise(resolve => server.close(resolve)); await mongoose.disconnect(); await database.stop();
  if (oldSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = oldSecret;
  if (oldEmailAllowlist === undefined) delete process.env.EMAIL_RECIPIENT_ALLOWLIST; else process.env.EMAIL_RECIPIENT_ALLOWLIST = oldEmailAllowlist;
});
async function call(actor, method, path, body) {
  const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${jwt.sign({ id: id(actor), sessionVersion: actor.sessionVersion ?? 0 }, process.env.JWT_SECRET)}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, body: await response.json() };
}
const api = (actor, method, path = '', body) => call(actor, method, '/meetings' + path, body);
async function slots(hours = 48, extra = {}, actor = f.advisor) {
  const response = await api(actor, 'POST', '/office-hours', { startsAt: future(hours), mode: 'In Person', room: 'Advising-1', ...extra });
  assert.equal(response.status, 201, JSON.stringify(response.body)); return response.body.items;
}
async function booked(hours = 48, actor = f.student) {
  const [slot] = await slots(hours);
  const response = await api(actor, 'POST', '', { slotId: id(slot), topic: 'Draft Review' });
  assert.equal(response.status, 201, JSON.stringify(response.body)); return AdvisingMeeting.findById(response.body.id);
}

test('roles cannot publish, book, read notes or access coordinator oversight outside their permissions', async () => {
  assert.equal((await api(null, 'GET')).status, 401);
  for (const actor of [f.normal, f.admin]) assert.equal((await api(actor, 'GET')).status, 403);
  for (const actor of [f.student, f.coordinator]) assert.equal((await api(actor, 'POST', '/office-hours', {})).status, 403);
  assert.equal((await api(f.advisor, 'POST', '', { topic: 'Draft Review' })).status, 403);
  assert.equal((await api(f.student, 'GET', '/notes/' + id(f.student))).status, 403);
  assert.equal((await api(f.student, 'GET', '/oversight')).status, 403);
});

test('office hours default to 30 minutes and reject invalid times, missing locations and overlapping publication', async () => {
  const [slot] = await slots();
  assert.equal(+new Date(slot.endsAt) - +new Date(slot.startsAt), 30 * 60000);
  assert.equal((await api(f.advisor, 'POST', '/office-hours', { startsAt: slot.startsAt, mode: 'In Person', room: 'Elsewhere' })).status, 409);
  for (const body of [
    { startsAt: future(-2), mode: 'In Person', room: 'A' }, { startsAt: future(72), mode: 'In Person' },
    { startsAt: future(72), mode: 'Online', customLink: 'javascript:alert(1)' },
    { startsAt: future(72), mode: 'Online', customLink: 'https://name:password@example.com' },
    { startsAt: future(72), mode: 'In Person', room: 'A', durationMinutes: 0 },
  ]) assert.equal((await api(f.advisor, 'POST', '/office-hours', body)).status, 400);
  const start = future(96), end = new Date(+new Date(start) + HOUR).toISOString();
  const custom = await slots(96, { startsAt: start, endsAt: end });
  assert.equal(custom.length, 1);
  assert.equal(+new Date(custom[0].endsAt) - +new Date(custom[0].startsAt), HOUR);
});

test('an explicit end time creates one meeting with its exact duration, including 23:00–23:20 Cairo', async () => {
  const now = meetingDate('2026-12-12T22:00');
  for (const [startsAt, endsAt, minutes] of [
    ['2026-12-12T23:00', '2026-12-12T23:20', 20],
    ['2026-12-13T10:00', '2026-12-13T10:45', 45],
    ['2026-12-13T23:50', '2026-12-14T00:10', 20],
  ]) {
    const result = await publishOfficeHours(f.advisor, { startsAt, endsAt, mode: 'In Person', room: 'Office' }, now);
    assert.equal(result.items.length, 1);
    assert.equal(+result.items[0].endsAt - +result.items[0].startsAt, minutes * 60000);
  }
  for (const endsAt of ['2026-12-14T10:00', '2026-12-14T09:59']) {
    await assert.rejects(publishOfficeHours(f.advisor, { startsAt: '2026-12-14T10:00', endsAt, mode: 'In Person', room: 'Office' }, now), { status: 400 });
  }
});

test('concurrent office-hour publishing cannot create overlaps', async () => {
  const body = { startsAt: future(), mode: 'In Person', room: 'Office' };
  const responses = await Promise.all([api(f.advisor, 'POST', '/office-hours', body), api(f.advisor, 'POST', '/office-hours', body)]);
  assert.deepEqual(responses.map(response => response.status).sort(), [201, 409]); assert.equal(await MeetingSlot.countDocuments(), 1);
});

test('Advisors can publish one minute ahead through the API without a notice-period restriction', async () => {
  const startsAt = new Date(Date.now() + 60000).toISOString();
  const response = await api(f.advisor, 'POST', '/office-hours', { startsAt, mode: 'In Person', room: 'Office' });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  assert.equal(new Date(response.body.items[0].startsAt).toISOString(), startsAt);
});

test('Cairo local publication accepts one minute ahead in winter and summer, but never now or the past', async () => {
  for (const day of ['2026-12-12', '2027-07-12']) {
    const now = meetingDate(`${day}T12:00`);
    const result = await publishOfficeHours(f.advisor, { startsAt: `${day}T12:01`, mode: 'In Person', room: 'Office' }, now);
    assert.equal(+result.items[0].startsAt - +now, 60000);
    for (const startsAt of [now.toISOString(), new Date(+now - 1).toISOString()]) {
      await assert.rejects(publishOfficeHours(f.advisor, { startsAt, mode: 'In Person', room: 'Office' }, now),
        error => error.status === 400 && /must start in the future/.test(error.message));
    }
    // There is no one-minute minimum either: any positive lead time is allowed.
    const immediate = await publishOfficeHours(f.other, { startsAt: new Date(+now + 1000).toISOString(), mode: 'In Person', room: 'Office' }, now);
    assert.equal(+immediate.items[0].startsAt - +now, 1000);
  }
});

test('booking is assigned-advisor scoped, accepts a topic and shows only free slots without other student details', async () => {
  const [mine] = await slots(), [foreign] = await slots(48, { room: 'Other' }, f.other);
  assert.deepEqual((await api(f.student, 'GET', '/office-hours')).body.items.map(slot => slot.id), [id(mine)]);
  assert.equal((await api(f.student, 'POST', '', { slotId: id(foreign), topic: 'Draft Review' })).status, 409);
  assert.equal((await api(f.student, 'POST', '', { slotId: id(mine), topic: 'Unsupported' })).status, 400);
  const response = await api(f.student, 'POST', '', { slotId: id(mine), topic: 'Extra Hours', description: 'Discuss my options' });
  assert.equal(response.status, 201);
  assert.equal((await api(f.second, 'GET', '/office-hours')).body.total, 0);
  assert.equal((await api(f.second, 'GET')).body.total, 0);
  const row = (await api(f.student, 'GET')).body.items[0]; assert.equal(row.topic, 'Extra Hours'); assert.equal(row.description, 'Discuss my options');
  assert.equal((await MeetingSlot.findById(mine._id)).bookedMeeting.toString(), response.body.id);
  assert.equal(await Notification.countDocuments({ category: 'Advising Meeting' }), 2);
});

test('two students racing for one slot and one student racing for different slots each allow only one booking', async () => {
  const [first] = await slots(), [second] = await slots(49);
  const responses = await Promise.all([api(f.student, 'POST', '', { slotId: id(first), topic: 'Draft Review' }), api(f.second, 'POST', '', { slotId: id(first), topic: 'Draft Review' })]);
  assert.deepEqual(responses.map(response => response.status).sort(), [201, 409]);
  const winner = await AdvisingMeeting.findOne();
  assert.equal((await api(id(winner.student) === id(f.student) ? f.student : f.second, 'POST', '', { slotId: id(second), topic: 'Draft Review' })).status, 409);
  const loser = id(winner.student) === id(f.student) ? f.second : f.student;
  const [third] = await slots(50);
  const races = await Promise.all([api(loser, 'POST', '', { slotId: id(second), topic: 'Draft Review' }), api(loser, 'POST', '', { slotId: id(third), topic: 'Draft Review' })]);
  assert.deepEqual(races.map(response => response.status).sort(), [201, 409]);
});

test('cancellation frees the slot, preserves history, notifies both sides and permits a replacement booking', async () => {
  const meeting = await booked();
  assert.equal((await api(f.other, 'POST', `/${meeting.id}/cancel`, { version: 1 })).status, 404);
  assert.equal((await api(f.student, 'POST', `/${meeting.id}/cancel`, { version: 1, reason: 'Cannot attend' })).status, 200);
  const cancelled = await AdvisingMeeting.findById(meeting._id);
  assert.equal(cancelled.status, 'Cancelled'); assert.equal(cancelled.history.at(-1).action, 'Cancelled');
  assert.equal((await MeetingSlot.findById(meeting.slot)).bookedMeeting, null);
  assert.equal(await Notification.countDocuments({ category: 'Advising Meeting' }), 4);
  for (const [recipient, path] of [[f.student, '/student/meetings'], [f.advisor, '/advisor/meetings']]) {
    const alert = await Notification.findOne({ recipientId: recipient._id, title: 'Advising meeting cancelled' });
    assert.equal(alert.actionLink, `${path}?status=Cancelled&meetingId=${meeting.id}`);
  }
  assert.equal((await api(f.student, 'POST', '', { slotId: id(meeting.slot), topic: 'Draft Review' })).status, 201);
  const target = `?status=Cancelled&meetingId=${meeting.id}`;
  assert.deepEqual((await api(f.student, 'GET', target)).body.items.map(row => row.id), [meeting.id]);
  assert.equal((await api(f.second, 'GET', target)).body.total, 0);
  assert.equal((await api(f.other, 'GET', target)).body.total, 0);
});

test('the two-hour change cutoff is enforced including its exact boundary and stale versions', async () => {
  const meeting = await booked();
  await assert.rejects(cancelMeeting(f.student, meeting.id, { version: 1 }, new Date(+meeting.startsAt - 2 * HOUR)), { status: 409 });
  await assert.rejects(cancelMeeting(f.student, meeting.id, { version: 9 }, new Date()), { status: 409 });
  await cancelMeeting(f.student, meeting.id, { version: 1 }, new Date(+meeting.startsAt - 2 * HOUR - 1));
});

test('rescheduling is atomic and preserves the old slot if the new one is occupied', async () => {
  const meeting = await booked(), otherMeeting = await booked(50, f.second), [free] = await slots(52);
  await assert.rejects(rescheduleMeeting(f.student, meeting.id, { slotId: id(otherMeeting.slot), version: 1 }), { status: 409 });
  assert.equal(id((await MeetingSlot.findById(meeting.slot)).bookedMeeting), meeting.id);
  await rescheduleMeeting(f.student, meeting.id, { slotId: id(free), version: 1 });
  assert.equal((await MeetingSlot.findById(meeting.slot)).bookedMeeting, null);
  assert.equal(id((await AdvisingMeeting.findById(meeting._id)).slot), id(free));
  assert.equal((await AdvisingMeeting.findById(meeting._id)).history.at(-1).action, 'Rescheduled from');
});

test('notification failure rolls back booking and slot reservation', async () => {
  const [slot] = await slots();
  mock.method(Notification, 'updateOne', async () => { throw new Error('Notification failed'); });
  await assert.rejects(bookMeeting(f.student, { slotId: id(slot), topic: 'Draft Review' }), /Notification failed/);
  assert.equal(await AdvisingMeeting.countDocuments(), 0); assert.equal((await MeetingSlot.findById(slot._id)).bookedMeeting, null);
});

test('attendance can only be recorded after a meeting, saves an internal note and cannot be submitted twice', async () => {
  const meeting = await booked();
  await assert.rejects(recordMeetingOutcome(f.advisor, meeting.id, { attendance: 'Attended', note: 'Private summary', version: 1 }), { status: 409 });
  await recordMeetingOutcome(f.advisor, meeting.id, { attendance: 'Attended', note: 'Private summary', version: 1 }, new Date(+meeting.endsAt + 1));
  const note = await AdvisingNote.findOne({ meeting: meeting._id });
  assert.equal(note.authorName, f.advisor.fullName); assert.equal(note.text, 'Private summary');
  const studentView = (await api(f.student, 'GET')).body; assert.ok(!JSON.stringify(studentView).includes('Private summary'));
  assert.equal((await api(f.student, 'GET', '/notes/' + id(f.student))).status, 403);
  await assert.rejects(recordMeetingOutcome(f.advisor, meeting.id, { attendance: 'Did Not Attend', version: 2 }, new Date(+meeting.endsAt + 2)), { status: 409 });
});

test('an expired unmarked appointment does not prevent a later upcoming booking', async () => {
  const meeting = await booked(), [slot] = await slots(72);
  await AdvisingMeeting.collection.updateOne({ _id: meeting._id }, { $set: { startsAt: new Date(Date.now() - 2 * HOUR), endsAt: new Date(Date.now() - HOUR) } });
  assert.equal((await api(f.advisor, 'GET', '?status=Awaiting%20Attendance')).body.total, 1);
  assert.equal((await api(f.student, 'POST', '', { slotId: id(slot), topic: 'Draft Review' })).status, 201);
  assert.equal((await AdvisingMeeting.findById(meeting._id)).status, 'Awaiting Attendance');
});

test('after reassignment only the new Advisor can read prior notes, and only their own notes can be edited', async () => {
  const path = '/notes/' + id(f.student);
  const note = await api(f.advisor, 'POST', path, { text: 'Original Advisor note' }); assert.equal(note.status, 201);
  assert.equal((await api(f.other, 'GET', path)).status, 404);
  await User.updateOne({ _id: f.student._id }, { $set: { assignedAdvisor: f.other._id } });
  assert.equal((await api(f.advisor, 'GET', path)).status, 404);
  assert.equal((await api(f.advisor, 'PATCH', `${path}/${note.body.id}`, { text: 'Late edit', version: 1 })).status, 404);
  const inherited = await api(f.other, 'GET', path); assert.equal(inherited.body.items[0].text, 'Original Advisor note'); assert.equal(inherited.body.items[0].canEdit, false);
  assert.equal((await api(f.other, 'PATCH', `${path}/${note.body.id}`, { text: 'Overwrite original', version: 1 })).status, 409);
  const own = await api(f.other, 'POST', path, { text: 'New Advisor note' });
  assert.equal((await api(f.other, 'PATCH', `${path}/${own.body.id}`, { text: 'Updated own note', version: 1 })).status, 200);
  assert.equal((await api(f.other, 'PATCH', `${path}/${own.body.id}`, { text: 'Stale edit', version: 1 })).status, 409);
  const coordinator = await api(f.coordinator, 'GET', path); assert.equal(coordinator.body.total, 2); assert.equal(coordinator.body.canAdd, false);
  assert.equal((await api(f.coordinator, 'POST', path, { text: 'Not an Advisor' })).status, 403);
});

test('reassignment releases a former Advisor reservation when a student books with the new Advisor', async () => {
  const meeting = await booked();
  await User.updateOne({ _id: f.student._id }, { $set: { assignedAdvisor: f.other._id } });
  assert.equal((await api(f.student, 'GET', '?status=Booked')).body.total, 0);
  const [slot] = await slots(60, { room: 'New office' }, f.other);
  assert.equal((await api(f.student, 'POST', '', { slotId: id(slot), topic: 'Draft Review' })).status, 201);
  assert.equal((await AdvisingMeeting.findById(meeting._id)).status, 'Cancelled');
  assert.equal((await MeetingSlot.findById(meeting.slot)).bookedMeeting, null);
});

test('Coordinator reassignment immediately cancels the old booking and frees the slot, including inside the student cutoff', async () => {
  const meeting = await booked(1);
  const [replacement] = await slots(60, {}, f.other);

  await assignAdvisor(f.student.id, f.other.id, f.coordinator);

  const cancelled = await AdvisingMeeting.findById(meeting._id);
  assert.equal(cancelled.status, 'Cancelled');
  assert.equal(cancelled.history.at(-1).action, 'Cancelled after reassignment');
  assert.equal(cancelled.reminderVersion, meeting.reminderVersion + 1);
  assert.equal((await MeetingSlot.findById(meeting.slot)).bookedMeeting, null);
  const alerts = await Notification.find({ title: 'Meeting cancelled after Advisor reassignment' }).lean();
  assert.equal(alerts.length, 2);
  assert.equal(alerts.find(alert => id(alert.recipientId) === f.student.id).actionLink, `/student/meetings?status=Cancelled&meetingId=${meeting.id}`);
  assert.equal((await api(f.student, 'GET', '?status=Booked')).body.total, 0);
  assert.equal((await api(f.student, 'POST', '', { slotId: id(replacement), topic: 'Draft Review' })).status, 201);
});

test('a failed cancellation notification rolls back the Advisor reassignment and slot release', async () => {
  const meeting = await booked();
  mock.method(Notification, 'updateOne', async () => { throw new Error('Notification unavailable'); });

  await assert.rejects(assignAdvisor(f.student.id, f.other.id, f.coordinator), /Notification unavailable/);

  assert.equal(id((await User.findById(f.student._id)).assignedAdvisor), f.advisor.id);
  assert.equal((await AdvisingMeeting.findById(meeting._id)).status, 'Booked');
  assert.equal(id((await MeetingSlot.findById(meeting.slot)).bookedMeeting), meeting.id);
});

test('removing an Advisor cancels their current bookings, releases the slots and links students to cancellation history', async () => {
  const first = await booked(1);
  const second = await booked(48, f.second);
  const previous = await AdvisingMeeting.create({
    student: f.student._id, advisor: f.advisor._id, slot: new mongoose.Types.ObjectId(),
    startsAt: new Date(future(-3)), endsAt: new Date(future(-2)), mode: 'In Person', room: 'Advising-1',
    topic: 'Draft Review', status: 'Attended',
  });
  const unrelated = await person('Unrelated', 'Advising Student', { assignedAdvisor: f.other._id });
  const [otherSlot] = await slots(48, {}, f.other);
  const otherBooking = await api(unrelated, 'POST', '', { slotId: id(otherSlot), topic: 'Draft Review' });
  assert.equal(otherBooking.status, 201);
  await MeetingReminder.create({
    meeting: first._id, recipient: f.student._id, version: first.reminderVersion, hoursBefore: 1, status: 'Pending',
  });

  const result = await removeAdvisor(f.advisor.email, f.coordinator);

  assert.equal(result.unassignedStudents, 2);
  assert.equal(result.cancelledMeetings, 2);
  assert.equal((await AdvisingMeeting.findById(previous._id)).status, 'Attended');
  assert.equal((await AdvisingMeeting.findById(otherBooking.body.id)).status, 'Booked');
  await assert.rejects(removeAdvisor(f.advisor.email, f.coordinator), { status: 409 });
  for (const [student, meeting] of [[f.student, first], [f.second, second]]) {
    assert.equal((await User.findById(student._id)).assignedAdvisor, null);
    assert.equal((await MeetingSlot.findById(meeting.slot)).bookedMeeting, null);
    const alert = await Notification.find({ recipientId: student._id, title: 'Meeting cancelled after Advisor removal' }).lean();
    const path = `?status=Cancelled&meetingId=${meeting.id}`;
    assert.equal(alert.length, 1);
    assert.equal(alert[0].actionLink, `/student/meetings${path}`);
    const { items } = (await api(student, 'GET', path)).body;
    assert.equal(items[0].status, 'Cancelled');
    assert.equal(items[0].joinUrl, null);
    assert.equal(items[0].history.at(-1).actor, f.coordinator.id);
  }
  let sent = 0;
  await runMeetingReminders(new Date(+first.startsAt - 50 * 60000), async () => { sent++; return { sent: true }; });
  assert.equal(sent, 0);
  assert.equal((await MeetingReminder.findOne({ meeting: first._id })).status, 'Suppressed');
  await addAdvisor(f.advisor.email);
  const restoredAdvisor = await User.findById(f.advisor._id).select('+sessionVersion');
  const availability = await api(restoredAdvisor, 'GET', '/office-hours');
  assert.equal(availability.status, 200);
  assert.equal(availability.body.items.length, 2);
  assert.ok(availability.body.items.every(slot => !slot.booked));
});

test('failure to save a meeting cancellation alert rolls back roster removal and unassignment', async () => {
  const meeting = await booked();
  mock.method(Notification, 'updateOne', async () => { throw new Error('Notification unavailable'); });
  await assert.rejects(removeAdvisor(f.advisor.email, f.coordinator), /Notification unavailable/);
  assert.equal((await User.findById(f.advisor._id)).isAdvisingActive, true);
  assert.equal(id((await User.findById(f.student._id)).assignedAdvisor), f.advisor.id);
  assert.equal((await AdvisingMeeting.findById(meeting._id)).status, 'Booked');
  assert.equal(id((await MeetingSlot.findById(meeting.slot)).bookedMeeting), meeting.id);
});

test('manual online links are validated, shown only after booking, and editable only by the assigned meeting Advisor', async () => {
  const initialLink = 'https://video.example.org/rooms/draft-review?invite=student';
  const updatedLink = 'http://meetings.example.org/advising';
  const [slot] = await slots(48, { mode: 'Online', customLink: initialLink });
  const available = (await api(f.student, 'GET', '/office-hours')).body; assert.ok(!JSON.stringify(available).includes(initialLink));
  const booking = await api(f.student, 'POST', '', { slotId: id(slot), topic: 'Draft Review' });
  assert.equal(booking.status, 201);
  assert.equal((await api(f.student, 'GET')).body.items[0].joinUrl, initialLink);
  const bookedAlerts = await Notification.find({ title: 'Advising meeting booked' }).lean();
  assert.equal(bookedAlerts.length, 2);
  assert.deepEqual(bookedAlerts.map(row => id(row.recipientId)).sort(), [id(f.student), id(f.advisor)].sort());
  assert.ok(bookedAlerts.every(row => row.message.includes(initialLink)));
  assert.equal((await api(f.student, 'PATCH', `/${booking.body.id}/link`, { version: 1, customLink: 'https://example.com' })).status, 403);
  for (const customLink of ['javascript:alert(1)', 'data:text/html,test', 'file:///tmp/meeting', 'https://name:password@example.org', 'not a URL']) {
    assert.equal((await api(f.advisor, 'PATCH', `/${booking.body.id}/link`, { version: 1, customLink })).status, 400);
  }
  assert.equal((await api(f.advisor, 'PATCH', `/${booking.body.id}/link`, { version: 1, customLink: updatedLink })).status, 200);
  assert.equal((await api(f.student, 'GET')).body.items[0].joinUrl, updatedLink);
  const changedAlerts = await Notification.find({ title: 'Meeting link updated' }).lean();
  assert.equal(changedAlerts.length, 2);
  assert.ok(changedAlerts.every(row => row.message.includes(updatedLink) && !row.message.includes(initialLink)));
  assert.equal((await api(f.student, 'POST', `/${booking.body.id}/cancel`, { version: 2 })).status, 200);
  const cancelledAlerts = await Notification.find({ title: 'Advising meeting cancelled' }).lean();
  assert.equal(cancelledAlerts.length, 2);
  assert.ok(cancelledAlerts.every(row => row.message.includes('cancelled') && !row.message.includes(updatedLink)));
  assert.equal((await api(f.student, 'GET', '?status=Cancelled')).body.items[0].joinUrl, null);
});

test('online rescheduling and reminders include the current Advisor-supplied link', async () => {
  const meeting = await booked(48);
  const customLink = 'https://conference.example.org/student-review';
  const [slot] = await slots(72, { mode: 'Online', customLink });
  assert.equal((await api(f.student, 'POST', `/${meeting.id}/reschedule`, { version: 1, slotId: id(slot) })).status, 200);
  const changedAlerts = await Notification.find({ title: 'Advising meeting rescheduled' }).lean();
  assert.equal(changedAlerts.length, 2);
  assert.ok(changedAlerts.every(row => row.message.includes(customLink)));
  const rescheduled = await AdvisingMeeting.findById(meeting._id), delivered = [];
  await runMeetingReminders(new Date(+rescheduled.startsAt - 24 * HOUR), async (recipient, appointment) => {
    delivered.push({ recipient: id(recipient), link: appointment.customLink });
    return { sent: true };
  });
  assert.equal(delivered.length, 2);
  assert.ok(delivered.every(row => row.link === customLink));
  const reminders = await Notification.find({ title: 'Upcoming advising meeting' }).lean();
  assert.equal(reminders.length, 2);
  assert.ok(reminders.every(row => row.message.includes(customLink)));
});

test('Cairo dates account for summer time and the response clock excludes Fridays only', () => {
  assert.equal(meetingDate('2026-12-10T10:00').toISOString(), '2026-12-10T08:00:00.000Z');
  assert.equal(meetingDate('2026-06-10T10:00').toISOString(), '2026-06-10T07:00:00.000Z');
  assert.throws(() => meetingDate('2026-02-30T10:00'), { status: 400 });
  assert.throws(() => meetingDate('2026-02-30T10:00:00Z'), { status: 400 });
  const thursday = meetingDate('2026-12-10T06:00'), saturday = meetingDate('2026-12-12T06:00'), sunday = meetingDate('2026-12-13T06:00');
  assert.equal(responseHoursWithoutFriday(thursday, saturday), 24);
  assert.equal(responseHoursWithoutFriday(thursday, sunday), 48);
  assert.equal(responseHoursWithoutFriday(meetingDate('2026-12-11T06:00'), meetingDate('2026-12-11T20:00')), 0);
  assert.equal(responseHoursWithoutFriday(meetingDate('2026-12-12T06:00'), meetingDate('2026-12-12T20:00')), 14);
  assert.equal(responseHoursWithoutFriday(meetingDate('2026-04-23T00:00'), meetingDate('2026-04-25T00:00')), 24);
  assert.equal(responseHoursWithoutFriday(meetingDate('2026-10-29T00:00'), meetingDate('2026-10-31T00:00')), 25);
});

test('coordinator workload distinguishes fully booked from no availability and flags three absences, not cancellations', async () => {
  const meeting = await booked();
  for (const status of ['Did Not Attend', 'Did Not Attend', 'Cancelled', 'Did Not Attend']) {
    await AdvisingMeeting.create({ student: f.second._id, advisor: f.advisor._id, slot: new mongoose.Types.ObjectId(), term: f.term._id,
      startsAt: new Date(Date.now() - 3 * HOUR), endsAt: new Date(Date.now() - 2 * HOUR), mode: 'In Person', room: 'Office', topic: 'Draft Review', status });
  }
  const response = await api(f.coordinator, 'GET', '/oversight'); assert.equal(response.status, 200);
  assert.equal(response.body.workloads.find(row => row.advisor.id === id(f.advisor)).status, 'Fully booked');
  assert.equal(response.body.workloads.find(row => row.advisor.id === id(f.other)).status, 'No availability published');
  assert.equal(response.body.repeatedAbsences[0].missed, 3);
  assert.equal((await api(f.coordinator, 'GET')).body.total, 5);
  assert.equal((await api(f.coordinator, 'POST', `/${meeting.id}/cancel`, { version: 1 })).status, 403);
});

test('overdue chat uses the first unanswered student message, excludes Friday, and coordinator reading does not mark it answered', async () => {
  const thread = await ChatThread.create({ student: f.student._id, advisor: f.advisor._id, assignmentVersion: 0, sequence: 3 });
  const thursday = meetingDate('2026-12-10T06:00');
  const messages = await ChatMessage.create([
    { thread: thread._id, sender: f.advisor._id, sequence: 1, clientId: 'advisor-message-1', text: 'Previous reply', createdAt: new Date(+thursday - HOUR) },
    { thread: thread._id, sender: f.student._id, sequence: 2, clientId: 'student-message-1', text: 'Need help', createdAt: thursday },
    { thread: thread._id, sender: f.student._id, sequence: 3, clientId: 'student-message-2', text: 'Follow-up', createdAt: meetingDate('2026-12-12T05:00') },
  ]);
  const { unansweredConversations } = await import('../services/meetingOversightService.js');
  assert.equal((await unansweredConversations(f.coordinator, meetingDate('2026-12-12T06:00')))[0].overdue, false);
  assert.equal((await unansweredConversations(f.coordinator, meetingDate('2026-12-13T06:00')))[0].overdue, true);
  const read = await api(f.coordinator, 'GET', '/conversations/' + thread.id); assert.equal(read.status, 200); assert.equal(read.body.messages.length, 3);
  assert.equal((await ChatThread.findById(thread._id)).advisorRead, 0);
  assert.equal((await api(f.student, 'GET', '/conversations/' + thread.id)).status, 403);
  await ChatMessage.create({ thread: thread._id, sender: f.advisor._id, sequence: 4, clientId: 'advisor-message-2', text: 'Answered', createdAt: meetingDate('2026-12-13T07:00') });
  assert.equal((await unansweredConversations(f.coordinator, meetingDate('2026-12-13T08:00'))).length, 0);
  assert.equal(messages.length, 3);
});

test('24-hour and 1-hour reminders notify both participants once, retry email without duplicating portal alerts, and suppress cancelled versions', async () => {
  const meeting = await booked(48), now = new Date(+meeting.startsAt - 24 * HOUR), sent = [];
  await runMeetingReminders(now, async recipient => { sent.push(recipient.email); return { sent: true }; });
  await runMeetingReminders(now, async recipient => { sent.push(recipient.email); return { sent: true }; });
  assert.equal(sent.length, 2); assert.equal(await MeetingReminder.countDocuments({ status: 'Sent', hoursBefore: 24 }), 2);
  const before = await Notification.countDocuments({ title: 'Upcoming advising meeting' }); assert.equal(before, 2);
  const finalHour = new Date(+meeting.startsAt - HOUR);
  await runMeetingReminders(finalHour, async () => { throw new Error('SMTP unavailable'); });
  assert.equal(await Notification.countDocuments({ title: 'Upcoming advising meeting' }), 4);
  await runMeetingReminders(new Date(+finalHour + 5 * 60000), async recipient => { sent.push(recipient.email); return { sent: true }; });
  assert.equal(sent.length, 4); assert.equal(await Notification.countDocuments({ title: 'Upcoming advising meeting' }), 4);
  const second = await booked(72, f.second);
  await cancelMeeting(f.second, second.id, { version: 1 });
  await runMeetingReminders(new Date(+second.startsAt - HOUR), async () => { throw new Error('Cancelled email should never be sent'); });
  assert.equal(await MeetingReminder.countDocuments({ meeting: second._id }), 0);
});

test('email recipients outside the existing allowlist are suppressed without opening SMTP', async () => {
  let opened = false;
  const nodemailer = (await import('nodemailer')).default;
  mock.method(nodemailer, 'createTransport', () => { opened = true; throw new Error('No SMTP expected'); });
  const result = await sendMeetingReminderEmail({ email: 'unlisted@example.invalid' }, {});
  assert.equal(result.skipped, true); assert.equal(opened, false);
});

test('reminder email includes the manual meeting link without contacting a mail server', async () => {
  const names = ['EMAIL_RECIPIENT_ALLOWLIST', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM'];
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]));
  let mail, closed = false;
  const recipient = { email: 'meeting@example.org', fullName: 'Meeting Student' };
  const customLink = 'https://conference.example.org/room/123';
  const nodemailer = (await import('nodemailer')).default;
  mock.method(nodemailer, 'createTransport', () => ({
    sendMail: async message => { mail = message; return { accepted: [recipient.email], rejected: [] }; },
    close: () => { closed = true; },
  }));
  try {
    Object.assign(process.env, { EMAIL_RECIPIENT_ALLOWLIST: recipient.email, SMTP_HOST: 'smtp.example.org', SMTP_PORT: '465',
      SMTP_USER: 'test-only', SMTP_PASS: 'test-only', MAIL_FROM: 'sender@example.org' });
    assert.equal((await sendMeetingReminderEmail(recipient, { topic: 'Draft Review', startsAt: new Date(future()), mode: 'Online', customLink })).sent, true);
    assert.equal(mail.to, recipient.email);
    assert.ok(mail.text.includes(customLink));
    assert.ok(mail.text.includes('Africa/Cairo'));
    assert.equal(closed, true);
  } finally {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name]; else process.env[name] = previous[name];
    }
  }
});

test('an Advisor can reschedule their own meeting, and booked or foreign office hours cannot be removed', async () => {
  const meeting = await booked(), [free] = await slots(72);
  assert.equal((await api(f.advisor, 'DELETE', '/office-hours/' + id(meeting.slot))).status, 409);
  assert.equal((await api(f.other, 'DELETE', '/office-hours/' + id(free))).status, 404);
  const changed = await api(f.advisor, 'POST', `/${meeting.id}/reschedule`, { slotId: id(free), version: 1 });
  assert.equal(changed.status, 200);
  assert.equal(id((await AdvisingMeeting.findById(meeting._id)).slot), id(free));
  assert.equal((await api(f.advisor, 'DELETE', '/office-hours/' + id(meeting.slot))).status, 200);
  assert.ok(!(await api(f.student, 'GET', '/office-hours')).body.items.some(slot => slot.id === id(meeting.slot)));
});

test('a reassigned Advisor can read a student meeting history but cannot change another Advisor meeting', async () => {
  const meeting = await booked();
  await User.updateOne({ _id: f.student._id }, { $set: { assignedAdvisor: f.other._id } });
  const response = await api(f.other, 'GET', '?studentId=' + id(f.student));
  assert.equal(response.status, 200); assert.equal(response.body.items[0].id, meeting.id);
  assert.equal(response.body.items[0].canChange, false); assert.equal(response.body.items[0].canRecordAttendance, false);
  assert.equal((await api(f.advisor, 'GET', '?studentId=' + id(f.student))).status, 404);
});

test('reassignment during a note save cannot leave an unauthorized note behind', async () => {
  const original = User.updateOne.bind(User); let reassigned = false;
  mock.method(User, 'updateOne', async (filter, update, options) => {
    if (!reassigned && update?.$inc?.meetingFence) {
      reassigned = true;
      await original({ _id: f.student._id }, { $set: { assignedAdvisor: f.other._id } });
    }
    return original(filter, update, options);
  });
  const response = await api(f.advisor, 'POST', '/notes/' + id(f.student), { text: 'Should not be saved after reassignment' });
  assert.equal(response.status, 404); assert.equal(await AdvisingNote.countDocuments(), 0);
});

test('concurrent reminder workers deliver one reminder per recipient', async () => {
  const meeting = await booked(), now = new Date(+meeting.startsAt - 24 * HOUR), sent = [];
  const send = async recipient => { sent.push(id(recipient)); await new Promise(resolve => setTimeout(resolve, 5)); return { sent: true }; };
  await Promise.all([runMeetingReminders(now, send), runMeetingReminders(now, send)]);
  assert.equal(sent.length, 2); assert.equal(new Set(sent).size, 2);
  assert.equal(await Notification.countDocuments({ title: 'Upcoming advising meeting' }), 2);
});

test('rescheduling suppresses queued old reminders, while a link-only update does not duplicate an existing reminder', async () => {
  const meeting = await booked(), now = new Date(+meeting.startsAt - 24 * HOUR), [later] = await slots(96);
  await runMeetingReminders(now, async () => { throw new Error('Retry later'); });
  await rescheduleMeeting(f.student, meeting.id, { slotId: id(later), version: 1 });
  let sent = 0;
  await runMeetingReminders(new Date(+now + 5 * 60000), async () => { sent++; return { sent: true }; });
  assert.equal(sent, 0); assert.equal(await MeetingReminder.countDocuments({ status: 'Suppressed' }), 2);
  const onlineStudent = f.second, [onlineSlot] = await slots(60, { mode: 'Online', customLink: 'https://meet.google.com/abc-defg-hij' });
  const booking = await api(onlineStudent, 'POST', '', { slotId: id(onlineSlot), topic: 'Draft Review' });
  const online = await AdvisingMeeting.findById(booking.body.id), reminderTime = new Date(+online.startsAt - 24 * HOUR);
  await runMeetingReminders(reminderTime, async () => { sent++; return { sent: true }; });
  const sentBeforeUpdate = sent;
  await api(f.advisor, 'PATCH', `/${online.id}/link`, { version: 1, customLink: 'https://teams.microsoft.com/l/meetup-join/test' });
  await runMeetingReminders(reminderTime, async () => { sent++; return { sent: true }; });
  assert.equal(sent, sentBeforeUpdate);
});
