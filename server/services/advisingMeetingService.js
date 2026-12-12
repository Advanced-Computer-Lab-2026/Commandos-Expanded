import mongoose from 'mongoose';
import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Notification from '../models/Notification.js';
import { AdvisingMeeting, AdvisingNote, MeetingSlot, MEETING_MODES, MEETING_TOPICS, MEETING_STATUSES } from '../models/AdvisingMeeting.js';
import { ApiError } from '../utils/ApiError.js';
import { bodyFields, enumeration, objectId, pagination } from '../utils/adminValidation.js';
import { assertMeetingChangeAllowed, id, meetingDate, meetingLink, meetingText } from '../utils/meetingRules.js';

const identityFields = 'fullName email studentId role assignedAdvisor isActive isAdvisingActive';
const identity = person => person ? { id: id(person), fullName: person.fullName, email: person.email, studentId: person.studentId } : null;
export const meetingPath = role => role === 'Advisor' ? '/advisor/meetings' : role === 'Coordinator' ? '/coordinator/meetings' : '/student/meetings';
export function requireMeetingRole(actor, roles = ['Advisor', 'Advising Student', 'Coordinator']) {
  if (!actor?._id || !roles.includes(actor.role) || actor.isActive === false || (actor.role === 'Advisor' && actor.isAdvisingActive === false)) {
    throw new ApiError(403, 'This meeting action is unavailable for your role.');
  }
}

export async function scopedMeetingStudent(actor, studentId, session = null) {
  requireMeetingRole(actor, ['Advisor', 'Coordinator']);
  const student = await User.findOne({ _id: objectId(studentId), role: 'Advising Student',
    ...(actor.role === 'Advisor' ? { assignedAdvisor: actor._id, isActive: true } : {}) }).select(identityFields).session(session).lean();
  if (!student) throw new ApiError(404, 'Assigned advising student not found.');
  return student;
}

async function studentFence(student, session) {
  const filter = { _id: student._id, role: 'Advising Student', assignedAdvisor: student.assignedAdvisor ?? null };
  const changed = await User.updateOne(filter, { $inc: { meetingFence: 1 } }, { session, timestamps: false });
  if (!changed.matchedCount) throw new ApiError(409, 'The student assignment changed. Reload and try again.');
}

async function transaction(work) {
  try { return await User.db.transaction(work); }
  catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'The slot is already booked, or you already have an upcoming meeting. Refresh and try again.');
    throw error;
  }
}

export async function notifyMeeting(meeting, title, event, session) {
  const location = meeting.status === 'Cancelled' ? 'This appointment is cancelled.'
    : meeting.mode === 'In Person' ? `Room: ${meeting.room}` : `Meeting link: ${meeting.customLink}`;
  for (const [recipientId, role] of [[meeting.student, 'Advising Student'], [meeting.advisor, 'Advisor']]) {
    const path = meetingPath(role);
    const actionLink = meeting.status !== 'Cancelled' ? path
      : role === 'Advisor' && ['reassigned', 'advisor-removed'].includes(event) ? null
      : `${path}?status=Cancelled&meetingId=${id(meeting)}`;
    await Notification.updateOne({ recipientId, eventKey: `meeting:${id(meeting)}:${meeting.version}:${event}` }, { $setOnInsert: {
      category: 'Advising Meeting', title, message: `${meeting.topic} · ${new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(meeting.startsAt)} (Cairo). ${location}`,
      actionLink, isRead: false,
    } }, { upsert: true, session });
  }
}

export async function publishOfficeHours(actor, body, now = new Date()) {
  requireMeetingRole(actor, ['Advisor']);
  const input = bodyFields(body, ['startsAt', 'endsAt', 'durationMinutes', 'mode', 'room', 'customLink']);
  const startsAt = meetingDate(input.startsAt);
  if (input.durationMinutes !== undefined && (!Number.isInteger(input.durationMinutes) || input.durationMinutes < 5 || input.durationMinutes > 240)) {
    throw new ApiError(400, 'Appointment duration must be a whole number between 5 and 240 minutes.');
  }
  const endsAt = input.endsAt ? meetingDate(input.endsAt, 'office-hours end') : new Date(+startsAt + (input.durationMinutes ?? 30) * 60000);
  // No minimum notice period: even a start one minute from now is valid.
  if (startsAt <= now) {
    throw new ApiError(400, 'Office hours must start in the future. Choose a time later than the current time in Cairo.');
  }
  const duration = input.durationMinutes ?? ((+endsAt - +startsAt) / 60000);
  if (endsAt <= startsAt || (+endsAt - +startsAt) % 60000 !== 0
    || (+endsAt - +startsAt) % (duration * 60000) !== 0 || +endsAt - +startsAt > 12 * 3600000) {
    throw new ApiError(400, 'The end time must be after the start time, in whole minutes, with office hours lasting no more than 12 hours.');
  }
  const mode = enumeration(input.mode, MEETING_MODES, 'meeting mode');
  const room = mode === 'In Person' ? meetingText(input.room, 'Room', 200) : '';
  const customLink = mode === 'Online' ? meetingLink(input.customLink) : '';
  return transaction(async session => {
    await User.updateOne({ _id: actor._id }, { $inc: { meetingFence: 1 } }, { session, timestamps: false });
    if (await MeetingSlot.exists({ advisor: actor._id, published: true, startsAt: { $lt: endsAt }, endsAt: { $gt: startsAt } }).session(session)) {
      throw new ApiError(409, 'These office hours overlap your existing availability.');
    }
    const slots = [];
    for (let start = +startsAt; start < +endsAt; start += duration * 60000) {
      slots.push({ advisor: actor._id, startsAt: new Date(start), endsAt: new Date(start + duration * 60000), mode, room, customLink });
    }
    return { items: await MeetingSlot.create(slots, { session, ordered: true }) };
  });
}

export async function unpublishOfficeHour(actor, slotId, now = new Date()) {
  requireMeetingRole(actor, ['Advisor']);
  return transaction(async session => {
    await User.updateOne({ _id: actor._id }, { $inc: { meetingFence: 1 } }, { session, timestamps: false });
    const slot = await MeetingSlot.findOne({ _id: objectId(slotId), advisor: actor._id, published: true }).session(session);
    if (!slot) throw new ApiError(404, 'Office-hours slot not found.');
    if (slot.bookedMeeting) throw new ApiError(409, 'Cancel the booked meeting before removing its availability.');
    if (slot.startsAt <= now) throw new ApiError(409, 'Past office hours cannot be removed.');
    slot.published = false;
    await slot.save({ session });
    return { message: 'Availability removed.' };
  });
}

function dateRange(query, now = new Date()) {
  const from = query.from ? meetingDate(query.from, 'start date') : now;
  const to = query.to ? meetingDate(query.to, 'end date') : new Date(+from + 30 * 86400000);
  if (to <= from || +to - +from > 367 * 86400000) throw new ApiError(400, 'Choose an increasing date range of at most one year.');
  return { from, to };
}

export async function listOfficeHours(actor, query = {}, now = new Date()) {
  requireMeetingRole(actor);
  const { from, to } = dateRange(query, now), { page, limit } = pagination(query);
  let advisorId = actor.role === 'Advisor' ? actor._id : query.advisorId ? objectId(query.advisorId) : null;
  if (actor.role === 'Advising Student') {
    const student = await User.findById(actor._id).select('assignedAdvisor').lean();
    const advisor = student?.assignedAdvisor && await User.findOne({ _id: student.assignedAdvisor, role: 'Advisor', isActive: true, isAdvisingActive: { $ne: false } }).select('_id').lean();
    advisorId = advisor?._id;
    if (!advisorId) return { items: [], total: 0, page, limit, advisor: null };
  }
  const filter = { published: true, startsAt: { $gte: from, $lt: to }, ...(advisorId ? { advisor: advisorId } : {}),
    ...(actor.role === 'Advising Student' ? { bookedMeeting: null } : {}) };
  const [rows, total] = await Promise.all([
    MeetingSlot.find(filter).populate('advisor', 'fullName email').sort({ startsAt: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    MeetingSlot.countDocuments(filter),
  ]);
  return { items: rows.map(slot => ({ id: id(slot), advisor: identity(slot.advisor), startsAt: slot.startsAt, endsAt: slot.endsAt,
    mode: slot.mode, room: slot.room || '', booked: Boolean(slot.bookedMeeting) })), total, page, limit };
}

async function bookableSlot(student, slotId, session, now) {
  const slot = await MeetingSlot.findOne({ _id: objectId(slotId), advisor: student.assignedAdvisor, published: true, bookedMeeting: null, startsAt: { $gt: now } }).session(session);
  if (!slot) throw new ApiError(409, 'This slot is no longer available with your assigned Advisor.');
  const advisor = await User.findOne({ _id: slot.advisor, role: 'Advisor', isActive: true, isAdvisingActive: { $ne: false } }).session(session).lean();
  if (!advisor) throw new ApiError(409, 'Your assigned Advisor is not available for bookings.');
  return slot;
}

async function bookingStudent(actor, session) {
  requireMeetingRole(actor, ['Advising Student']);
  const student = await User.findOne({ _id: actor._id, role: 'Advising Student', isActive: true }).session(session).lean();
  if (!student?.assignedAdvisor) throw new ApiError(409, 'An Advisor must be assigned before you can book a meeting.');
  await studentFence(student, session);
  return student;
}

async function reserveSlot(slot, meetingId, session) {
  const reserved = await MeetingSlot.updateOne({ _id: slot._id, published: true, bookedMeeting: null }, { $set: { bookedMeeting: meetingId } }, { session });
  if (reserved.modifiedCount !== 1) throw new ApiError(409, 'Another student just booked this slot. Please choose another.');
}

async function expirePastReservation(studentId, now, session) {
  await AdvisingMeeting.updateMany({ student: studentId, status: 'Booked', endsAt: { $lte: now } }, { $set: { status: 'Awaiting Attendance' } }, { session });
}

async function cancelBooking(meeting, { reason, action, actor, title, event, now, session }) {
  meeting.status = 'Cancelled';
  meeting.cancelledReason = reason;
  meeting.version += 1;
  meeting.reminderVersion += 1;
  meeting.history.push({ action, actor, at: now, startsAt: meeting.startsAt, endsAt: meeting.endsAt });
  await meeting.save({ session });
  await MeetingSlot.updateOne({ _id: meeting.slot, bookedMeeting: meeting._id }, { $set: { bookedMeeting: null } }, { session });
  await notifyMeeting(meeting, title, event, session);
}

export async function reconcileStudentMeetings(student, now, session) {
  // Release stale reservations in the same transaction as assignment or booking.
  const stale = await AdvisingMeeting.find({ student: student._id, status: 'Booked', advisor: { $ne: student.assignedAdvisor }, endsAt: { $gt: now } }).session(session);
  for (const meeting of stale) {
    await cancelBooking(meeting, {
      reason: 'Advisor assignment changed.', action: 'Cancelled after reassignment',
      title: 'Meeting cancelled after Advisor reassignment', event: 'reassigned', now, session,
    });
  }
}

export async function cancelRemovedAdvisorMeetings(advisorId, actorId, now, session) {
  const meetings = await AdvisingMeeting.find({ advisor: advisorId, status: 'Booked', endsAt: { $gt: now } }).session(session);
  for (const meeting of meetings) {
    await cancelBooking(meeting, {
      reason: 'The Advisor was removed from the advising roster.',
      action: 'Cancelled after Advisor removal', actor: actorId,
      title: 'Meeting cancelled after Advisor removal', event: 'advisor-removed', now, session,
    });
  }
  return meetings.length;
}

export async function bookMeeting(actor, body, now = new Date()) {
  const input = bodyFields(body, ['slotId', 'topic', 'description']);
  const topic = enumeration(input.topic, MEETING_TOPICS, 'meeting topic');
  const description = meetingText(input.description, 'Description', 2000, true);
  return transaction(async session => {
    const student = await bookingStudent(actor, session);
    await expirePastReservation(student._id, now, session);
    await reconcileStudentMeetings(student, now, session);
    if (await AdvisingMeeting.exists({ student: student._id, status: 'Booked' }).session(session)) throw new ApiError(409, 'You may have only one upcoming booked meeting at a time.');
    const slot = await bookableSlot(student, input.slotId, session, now);
    const term = await AcademicTerm.findOne({ isCurrent: true }).select('_id').session(session).lean();
    const meetingId = new mongoose.Types.ObjectId();
    await reserveSlot(slot, meetingId, session);
    const [meeting] = await AdvisingMeeting.create([{ _id: meetingId, student: student._id, advisor: slot.advisor, slot: slot._id, term: term?._id,
      startsAt: slot.startsAt, endsAt: slot.endsAt, mode: slot.mode, room: slot.room, customLink: slot.customLink, topic, description,
      history: [{ action: 'Booked', at: now, actor: actor._id, startsAt: slot.startsAt, endsAt: slot.endsAt }] }], { session });
    await notifyMeeting(meeting, 'Advising meeting booked', 'booked', session);
    return { id: id(meeting), message: 'Meeting booked.' };
  });
}

async function ownedMeeting(actor, meetingId, session) {
  requireMeetingRole(actor, ['Advisor', 'Advising Student']);
  const meeting = await AdvisingMeeting.findOne({ _id: objectId(meetingId), [actor.role === 'Advisor' ? 'advisor' : 'student']: actor._id }).session(session);
  if (!meeting) throw new ApiError(404, 'Meeting not found.');
  if (actor.role === 'Advisor') await scopedMeetingStudent(actor, id(meeting.student), session);
  return meeting;
}

export async function cancelMeeting(actor, meetingId, body, now = new Date()) {
  const input = bodyFields(body, ['reason', 'version']);
  const reason = meetingText(input.reason, 'Cancellation reason', 1000, true);
  return transaction(async session => {
    const meeting = await ownedMeeting(actor, meetingId, session);
    if (input.version !== meeting.version) throw new ApiError(409, 'The meeting changed. Reload before cancelling.');
    assertMeetingChangeAllowed(meeting, now);
    await cancelBooking(meeting, {
      reason, action: 'Cancelled', actor: actor._id, title: 'Advising meeting cancelled', event: 'cancelled', now, session,
    });
    return { message: 'Meeting cancelled.' };
  });
}

export async function rescheduleMeeting(actor, meetingId, body, now = new Date()) {
  requireMeetingRole(actor, ['Advisor', 'Advising Student']);
  const input = bodyFields(body, ['slotId', 'version']);
  return transaction(async session => {
    const meeting = await ownedMeeting(actor, meetingId, session);
    const student = actor.role === 'Advisor' ? await scopedMeetingStudent(actor, id(meeting.student), session) : await bookingStudent(actor, session);
    if (actor.role === 'Advisor') await studentFence(student, session);
    if (input.version !== meeting.version) throw new ApiError(409, 'The meeting changed. Reload before rescheduling.');
    assertMeetingChangeAllowed(meeting, now);
    const slot = await bookableSlot(student, input.slotId, session, now);
    await reserveSlot(slot, meeting._id, session);
    await MeetingSlot.updateOne({ _id: meeting.slot, bookedMeeting: meeting._id }, { $set: { bookedMeeting: null } }, { session });
    meeting.history.push({ action: 'Rescheduled from', actor: actor._id, at: now, startsAt: meeting.startsAt, endsAt: meeting.endsAt });
    Object.assign(meeting, { slot: slot._id, advisor: slot.advisor, startsAt: slot.startsAt, endsAt: slot.endsAt, mode: slot.mode,
      room: slot.room, customLink: slot.customLink, version: meeting.version + 1, reminderVersion: meeting.reminderVersion + 1 });
    await meeting.save({ session });
    await notifyMeeting(meeting, 'Advising meeting rescheduled', 'rescheduled', session);
    return { message: 'Meeting rescheduled.' };
  });
}

export async function recordMeetingOutcome(actor, meetingId, body, now = new Date()) {
  requireMeetingRole(actor, ['Advisor']);
  const input = bodyFields(body, ['attendance', 'note', 'version']);
  const attendance = enumeration(input.attendance, ['Attended', 'Did Not Attend'], 'attendance');
  const text = meetingText(input.note, 'Meeting note', 5000, true);
  return transaction(async session => {
    const meeting = await ownedMeeting(actor, meetingId, session);
    if (input.version !== meeting.version) throw new ApiError(409, 'The meeting changed. Reload before recording attendance.');
    const student = await scopedMeetingStudent(actor, id(meeting.student), session);
    await studentFence(student, session);
    if (!['Booked', 'Awaiting Attendance'].includes(meeting.status) || meeting.endsAt > now) throw new ApiError(409, 'Attendance can be recorded once, after the meeting ends.');
    meeting.status = attendance; meeting.attendanceAt = now; meeting.version += 1;
    await meeting.save({ session });
    if (text) await AdvisingNote.create([{ student: meeting.student, meeting: meeting._id, author: actor._id, authorName: actor.fullName, text }], { session });
    return { message: 'Attendance and meeting notes saved.' };
  });
}

export async function listMeetings(actor, query = {}, now = new Date()) {
  requireMeetingRole(actor);
  const { page, limit } = pagination(query), filter = {};
  if (actor.role === 'Advising Student') filter.student = actor._id;
  if (actor.role === 'Advisor') {
    filter.advisor = actor._id;
    filter.student = { $in: await User.distinct('_id', { role: 'Advising Student', assignedAdvisor: actor._id, isActive: true }) };
  }
  if (query.studentId && actor.role !== 'Advising Student') {
    await scopedMeetingStudent(actor, query.studentId);
    filter.student = objectId(query.studentId);
    if (actor.role === 'Advisor') delete filter.advisor;
  }
  if (actor.role === 'Coordinator' && query.advisorId) filter.advisor = objectId(query.advisorId);
  if (query.meetingId) filter._id = objectId(query.meetingId);
  if (query.status) {
    enumeration(query.status, MEETING_STATUSES, 'meeting status');
    if (query.status === 'Awaiting Attendance') filter.$or = [{ status: 'Awaiting Attendance' }, { status: 'Booked', endsAt: { $lte: now } }];
    else { filter.status = query.status; if (query.status === 'Booked') filter.endsAt = { $gt: now }; }
    if (query.status === 'Booked' && actor.role === 'Advising Student') {
      const student = await User.findById(actor._id).select('assignedAdvisor').lean();
      filter.advisor = student?.assignedAdvisor ?? null;
    }
  }
  if (query.from || query.to) { const { from, to } = dateRange(query, now); filter.startsAt = { $gte: from, $lt: to }; }
  const [rows, total] = await Promise.all([
    AdvisingMeeting.find(filter).populate('student advisor', identityFields).sort({ startsAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    AdvisingMeeting.countDocuments(filter),
  ]);
  return { items: rows.map(row => ({ id: id(row), student: identity(row.student), advisor: identity(row.advisor), startsAt: row.startsAt, endsAt: row.endsAt,
    topic: row.topic, description: row.description, mode: row.mode, room: row.room,
    status: row.status === 'Booked' && row.endsAt <= now ? 'Awaiting Attendance' : row.status, version: row.version,
    joinUrl: row.status === 'Cancelled' ? null : row.mode === 'Online' ? row.customLink : null,
    cancelledReason: row.cancelledReason, history: row.history,
    canChange: (actor.role === 'Advising Student' || (actor.role === 'Advisor' && id(row.advisor) === id(actor))) && row.status === 'Booked' && +row.startsAt - +now > 7200000,
    canRecordAttendance: actor.role === 'Advisor' && id(row.advisor) === id(actor) && ['Booked', 'Awaiting Attendance'].includes(row.status) && row.endsAt <= now,
  })), total, page, limit, serverNow: now, topics: MEETING_TOPICS };
}

export async function listStudentNotes(actor, studentId, query = {}) {
  await scopedMeetingStudent(actor, studentId);
  const { page, limit } = pagination(query), filter = { student: objectId(studentId) };
  const [rows, total] = await Promise.all([
    AdvisingNote.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(), AdvisingNote.countDocuments(filter),
  ]);
  return { items: rows.map(note => ({ id: id(note), authorName: note.authorName, meetingId: note.meeting, text: note.text,
    version: note.version, createdAt: note.createdAt, updatedAt: note.updatedAt,
    canEdit: actor.role === 'Advisor' && id(note.author) === id(actor),
  })), total, page, limit, canAdd: actor.role === 'Advisor' };
}

export async function saveStudentNote(actor, studentId, body, noteId = null) {
  requireMeetingRole(actor, ['Advisor']);
  const input = bodyFields(body, noteId ? ['text', 'version'] : ['text']);
  const text = meetingText(input.text, 'Note', 5000);
  return transaction(async session => {
    const student = await scopedMeetingStudent(actor, studentId, session);
    await studentFence(student, session);
    if (!noteId) {
      const [note] = await AdvisingNote.create([{ student: student._id, author: actor._id, authorName: actor.fullName, text }], { session });
      return { id: id(note), message: 'Note added to the student profile.' };
    }
    const updated = await AdvisingNote.updateOne({ _id: objectId(noteId), student: student._id, author: actor._id, version: input.version },
      { $set: { text }, $inc: { version: 1 } }, { session });
    if (!updated.modifiedCount) throw new ApiError(409, 'Only your own unchanged notes can be edited. Reload before trying again.');
    return { message: 'Note updated.' };
  });
}

export async function updateMeetingLink(actor, meetingId, body) {
  requireMeetingRole(actor, ['Advisor']);
  const input = bodyFields(body, ['customLink', 'version']);
  const customLink = meetingLink(input.customLink);
  return transaction(async session => {
    const meeting = await ownedMeeting(actor, meetingId, session);
    if (meeting.status !== 'Booked' || meeting.endsAt <= new Date() || meeting.mode === 'In Person') throw new ApiError(409, 'Only an upcoming online meeting link can be changed.');
    if (input.version !== meeting.version) throw new ApiError(409, 'The meeting changed. Reload before updating the link.');
    Object.assign(meeting, { mode: 'Online', customLink, version: meeting.version + 1 });
    await notifyMeeting(meeting, 'Meeting link updated', 'link', session);
    await meeting.save({ session });
    return { message: 'Your meeting link was saved.' };
  });
}
