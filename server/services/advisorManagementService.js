import mongoose from 'mongoose';
import User from '../models/User.js';
import Schedule from '../models/Schedule.js';
import ActivityLog from '../models/ActivityLog.js';
import { ApiError } from '../utils/ApiError.js';
import { sendAdvisorAddedEmail, sendAdvisorRemovedEmail } from './emailService.js';

const STAFF_EMAIL = /^[a-zA-Z0-9._%+-]+@guc\.edu\.eg$/;

const summary = (u) => ({ id: u._id, fullName: u.fullName, email: u.email });

/* Finds the advisor account behind a GUC email, or explains why that email cannot be an advisor. */
async function findAdvisorAccount(rawEmail) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!STAFF_EMAIL.test(email)) throw new ApiError(400, 'Enter a valid GUC staff email (@guc.edu.eg)');

  const user = await User.findOne({ email });
  if (!user) throw new ApiError(404, 'No account exists for this email');
  if (user.role !== 'Advisor') throw new ApiError(400, 'This account is not an advisor account');
  return user;
}

/* Audit entry for advisor changes. Kept in ActivityLog so the history survives reassignment and removal. */
async function logAdvisorChange({ student, action, actor, metadata }) {
  const latest = await Schedule.findOne({ student: student._id }).sort('-updatedAt').select('version');
  await ActivityLog.create({
    student: student._id,
    studentId: student.studentId || String(student._id),
    action,
    scheduleVersion: latest?.version ?? 0,
    staffMember: actor._id,
    staffFullName: actor.fullName,
    staffEmail: actor.email,
    staffRole: actor.role,
    metadata,
  });
}

/* Email is best-effort: a mail failure must not undo the roster change (Req 13). */
async function dispatchEmail(send, advisor) {
  try {
    await send({ email: advisor.email, fullName: advisor.fullName });
    return true;
  } catch (err) {
    console.error(`Advisor email to ${advisor.email} failed:`, err.message);
    return false;
  }
}

/* Req 11 — show the advisor's full name once a valid email is entered. */
export async function lookupAdvisor(email) {
  const advisor = await findAdvisorAccount(email);
  return { ...summary(advisor), isAdvisingActive: advisor.isAdvisingActive };
}

/* Advisors currently in the advising system, with their student counts (Req 11, 12, 14). */
export async function listAdvisors() {
  const advisors = await User.find({ role: 'Advisor', isAdvisingActive: true }).sort('fullName').select('fullName email');
  const counts = await User.aggregate([
    { $match: { role: 'Advising Student', assignedAdvisor: { $in: advisors.map((a) => a._id) } } },
    { $group: { _id: '$assignedAdvisor', count: { $sum: 1 } } },
  ]);
  const countById = new Map(counts.map((c) => [String(c._id), c.count]));
  return advisors.map((a) => ({ ...summary(a), studentCount: countById.get(String(a._id)) || 0 }));
}

/* Req 11 + 13 — add an advisor to the advising system by GUC email and email them. */
export async function addAdvisor(email) {
  const advisor = await findAdvisorAccount(email);
  if (advisor.isAdvisingActive) throw new ApiError(409, 'This advisor is already in the advising system');

  advisor.isAdvisingActive = true;
  await advisor.save();

  const emailSent = await dispatchEmail(sendAdvisorAddedEmail, advisor);
  return { advisor: summary(advisor), emailSent };
}

/* Req 12 + 13 — remove an advisor by GUC email. Students are unassigned; history is never deleted. */
export async function removeAdvisor(email, actor) {
  const advisor = await findAdvisorAccount(email);
  if (!advisor.isAdvisingActive) throw new ApiError(409, 'This advisor is not in the advising system');

  advisor.isAdvisingActive = false;
  await advisor.save();

  const students = await User.find({ assignedAdvisor: advisor._id });
  await User.updateMany({ assignedAdvisor: advisor._id }, { $set: { assignedAdvisor: null } });
  for (const student of students) {
    await logAdvisorChange({
      student,
      action: 'Advisor Removed',
      actor,
      metadata: { removedAdvisor: summary(advisor) },
    });
  }

  const emailSent = await dispatchEmail(sendAdvisorRemovedEmail, advisor);
  return { advisor: summary(advisor), unassignedStudents: students.length, emailSent };
}

/* Req 14 — assign or reassign an advisor. Only the advisor link changes; schedule, requests and plans are untouched. */
export async function assignAdvisor(studentId, advisorId, actor) {
  if (!mongoose.isValidObjectId(studentId) || !mongoose.isValidObjectId(advisorId)) {
    throw new ApiError(400, 'Invalid student or advisor id');
  }

  const student = await User.findById(studentId).populate('assignedAdvisor', 'fullName email');
  if (!student || student.role !== 'Advising Student') throw new ApiError(404, 'Advising student not found');

  const advisor = await User.findOne({ _id: advisorId, role: 'Advisor', isAdvisingActive: true });
  if (!advisor) throw new ApiError(404, 'Advisor not found in the advising system');

  const previous = student.assignedAdvisor;
  if (previous && String(previous._id) === String(advisor._id)) {
    throw new ApiError(409, 'This advisor is already assigned to the student');
  }

  student.assignedAdvisor = advisor._id;
  await student.save();

  await logAdvisorChange({
    student,
    action: 'Advisor Assigned',
    actor,
    metadata: { previousAdvisor: previous ? summary(previous) : null, newAdvisor: summary(advisor) },
  });

  return {
    student: { id: student._id, fullName: student.fullName },
    assignedAdvisor: summary(advisor),
    previousAdvisor: previous ? summary(previous) : null,
  };
}
