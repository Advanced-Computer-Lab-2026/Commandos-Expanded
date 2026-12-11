import mongoose from 'mongoose';
import User from '../models/User.js';
import Schedule from '../models/Schedule.js';
import ActivityLog from '../models/ActivityLog.js';
import Notification from '../models/Notification.js';
import { ApiError } from '../utils/ApiError.js';
import { sendAdvisorAddedEmail, sendAdvisorRemovedEmail } from './emailService.js';
import { isEmailRecipientAllowed } from '../utils/emailRecipientPolicy.js';
import { cancelRemovedAdvisorMeetings, reconcileStudentMeetings } from './advisingMeetingService.js';

const STAFF_EMAIL = /^[a-zA-Z0-9._%+-]+@guc\.edu\.eg$/;

const summary = (u) => ({ id: u._id, fullName: u.fullName, email: u.email });

/* Finds the advisor account behind a GUC email, or explains why that email cannot be an advisor. */
async function findAdvisorAccount(rawEmail, allowUnassigned = false) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!STAFF_EMAIL.test(email)) throw new ApiError(400, 'Enter a valid GUC staff email (@guc.edu.eg)');

  const user = await User.findOne({ email }).select('fullName email role isAdvisingActive').lean();
  if (!user) throw new ApiError(404, 'No account exists for this email');
  if (user.role !== 'Advisor' && !(allowUnassigned && !user.role)) throw new ApiError(400, 'This account already has a different role');
  return user;
}

/*
 * Audit entries for advisor changes, kept in ActivityLog so history survives reassignment and removal.
 * Each student's latest schedule version is fetched in one aggregate and the entries are written with one insertMany,
 * so removing an advisor with many students costs a fixed number of queries instead of two per student.
 */
async function logAdvisorChanges({ students, action, actor, metadataFor, session }) {
  if (students.length === 0) return;

  const latest = await Schedule.aggregate([
    { $match: { student: { $in: students.map((s) => s._id) } } },
    { $sort: { updatedAt: -1 } },
    { $group: { _id: '$student', version: { $first: '$version' } } },
  ]).session(session ?? null);
  const versionByStudent = new Map(latest.map((l) => [String(l._id), l.version]));

  await ActivityLog.insertMany(
    students.map((student) => ({
      student: student._id,
      studentId: student.studentId || String(student._id),
      action,
      scheduleVersion: versionByStudent.get(String(student._id)) ?? 0,
      staffMember: actor._id,
      staffFullName: actor.fullName,
      staffEmail: actor.email,
      staffRole: actor.role,
      metadata: metadataFor(student),
    })),
    { session }
  );
}

// How long a roster change waits for the notification email before answering. A slow mail server must not make the
// browser time out on a change that has already been saved; the email keeps sending in the background.
const emailWaitMs = () => Number(process.env.ADVISOR_EMAIL_WAIT_MS) || 4000;

/* Email is best-effort: a mail failure must not undo the roster change (Req 13).
   Resolves true (sent), false (failed) or 'pending' (still sending when the wait ran out). */
async function dispatchEmail(send, advisor) {
  if (!isEmailRecipientAllowed(advisor.email)) return 'suppressed';
  const sending = (async () => {
    try {
      if (!process.env.SMTP_USER) throw new Error('SMTP is not configured; no notification email was sent');
      await send({ email: advisor.email, fullName: advisor.fullName });
      return true;
    } catch (err) {
      console.error(`Advisor email to ${advisor.email} failed:`, err.message);
      return false;
    }
  })();
  let timer;
  const waited = new Promise((resolve) => { timer = setTimeout(() => resolve('pending'), emailWaitMs()); });
  try {
    return await Promise.race([sending, waited]);
  } finally {
    clearTimeout(timer);
  }
}

/* Req 11 — show the advisor's full name once a valid email is entered. */
export async function lookupAdvisor(email) {
  const advisor = await findAdvisorAccount(email, true);
  return { ...summary(advisor), isAdvisingActive: Boolean(advisor.isAdvisingActive) };
}

/* All advisor accounts, including those not yet in the advising roster. */
export async function listAdvisors() {
  const advisors = await User.find({ $or: [{ role: 'Advisor' }, { role: null }, { role: '' }] }).sort('fullName').select('fullName email role isAdvisingActive').lean();
  const counts = await User.aggregate([
    { $match: { role: 'Advising Student', assignedAdvisor: { $in: advisors.map((a) => a._id) } } },
    { $group: { _id: '$assignedAdvisor', count: { $sum: 1 } } },
  ]);
  const countById = new Map(counts.map((c) => [String(c._id), c.count]));
  return advisors.map((a) => ({ ...summary(a), role: a.role || null, isAdvisingActive: a.role === 'Advisor' && Boolean(a.isAdvisingActive), studentCount: countById.get(String(a._id)) || 0 }));
}

/* Req 11 + 13 — add an advisor to the advising system by GUC email and email them. */
export async function addAdvisor(email) {
  const advisor = await findAdvisorAccount(email, true);

  // Conditional update: of two concurrent requests only one flips the flag, so only one email is sent.
  const { modifiedCount } = await User.updateOne(
    { _id: advisor._id, role: advisor.role ?? null, isAdvisingActive: { $ne: true } },
    { $set: { role: 'Advisor', isAdvisingActive: true } }
  );
  if (modifiedCount === 0) throw new ApiError(409, 'This advisor is already in the advising system');

  const mail = await dispatchEmail(sendAdvisorAddedEmail, advisor);
  return { advisor: summary(advisor), emailSent: mail === true, emailPending: mail === 'pending', emailSuppressed: mail === 'suppressed' };
}

/* Req 12 + 13 — remove an advisor by GUC email. Students are unassigned; history is never deleted. */
export async function removeAdvisor(email, actor) {
  const advisor = await findAdvisorAccount(email);

  const { unassignedStudents, cancelledMeetings } = await User.db.transaction(async session => {
    const { modifiedCount } = await User.updateOne(
      { _id: advisor._id, role: 'Advisor', isAdvisingActive: true },
      { $set: { isAdvisingActive: false }, $inc: { sessionVersion: 1 } },
      { session }
    );
    if (modifiedCount === 0) throw new ApiError(409, 'This advisor is not in the advising system');

    const students = await User.find({ assignedAdvisor: advisor._id }).select('studentId').session(session).lean();
    await User.updateMany({ _id: { $in: students.map((s) => s._id) }, assignedAdvisor: advisor._id }, {
      $set: { assignedAdvisor: null }, $inc: { advisorAssignmentVersion: 1 },
    }, { session });
    const cancelledMeetings = await cancelRemovedAdvisorMeetings(advisor._id, actor._id, new Date(), session);
    await logAdvisorChanges({
      students,
      action: 'Advisor Removed',
      actor,
      metadataFor: () => ({ removedAdvisor: summary(advisor) }),
      session,
    });
    return { unassignedStudents: students.length, cancelledMeetings };
  });

  const mail = await dispatchEmail(sendAdvisorRemovedEmail, advisor);
  return { advisor: summary(advisor), unassignedStudents, cancelledMeetings, emailSent: mail === true, emailPending: mail === 'pending', emailSuppressed: mail === 'suppressed' };
}

/* Req 14 — assign or reassign an advisor and release upcoming meetings with the previous advisor. */
export async function assignAdvisor(studentId, advisorId, actor) {
  if (!mongoose.isValidObjectId(studentId) || !mongoose.isValidObjectId(advisorId)) {
    throw new ApiError(400, 'Invalid student or advisor id');
  }

  const [student, advisor] = await Promise.all([
    User.findOne({ _id: studentId, role: 'Advising Student' })
      .select('fullName studentId assignedAdvisor')
      .populate('assignedAdvisor', 'fullName email')
      .lean(),
    User.findOne({ _id: advisorId, role: 'Advisor', isAdvisingActive: true }).select('fullName email').lean(),
  ]);
  if (!student) throw new ApiError(404, 'Advising student not found');
  if (!advisor) throw new ApiError(404, 'Advisor not found in the advising system');

  const previous = student.assignedAdvisor;
  if (previous && String(previous._id) === String(advisor._id)) {
    throw new ApiError(409, 'This advisor is already assigned to the student');
  }

  // Only applies if the student still has the advisor we read, so a concurrent reassignment is never silently overwritten.
  await User.db.transaction(async session => {
    // Serialize assignments to this Advisor with their removal from the roster.
    const stillOnRoster = await User.updateOne(
      { _id: advisor._id, role: 'Advisor', isAdvisingActive: true },
      { $inc: { meetingFence: 1 } },
      { session, timestamps: false }
    );
    if (stillOnRoster.matchedCount === 0) throw new ApiError(409, 'This advisor is no longer in the advising system');

    const { modifiedCount } = await User.updateOne(
      { _id: student._id, assignedAdvisor: previous?._id ?? null },
      { $set: { assignedAdvisor: advisor._id }, $inc: { advisorAssignmentVersion: 1 } },
      { session }
    );
    if (modifiedCount === 0) throw new ApiError(409, "The student's advisor was changed by someone else. Reload and try again");

    await reconcileStudentMeetings({ _id: student._id, assignedAdvisor: advisor._id }, new Date(), session);

    await logAdvisorChanges({
      students: [student],
      action: 'Advisor Assigned',
      actor,
      metadataFor: () => ({ previousAdvisor: previous ? summary(previous) : null, newAdvisor: summary(advisor) }),
      session,
    });

    await Notification.create([{
      recipientId: advisor._id,
      category: 'Advisor Assignment',
      title: 'New advising student assigned',
      message: `${student.fullName}${student.studentId ? ` (${student.studentId})` : ''} has been assigned to you.`,
      actionLink: `/advisor/advising-students/${student._id}`,
      isRead: false,
    }], { session });
  });

  return {
    student: { id: student._id, fullName: student.fullName },
    assignedAdvisor: summary(advisor),
    previousAdvisor: previous ? summary(previous) : null,
  };
}
