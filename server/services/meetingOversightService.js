import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import { ChatThread, ChatMessage } from '../models/AdvisingChat.js';
import { AdvisingMeeting, MeetingSlot } from '../models/AdvisingMeeting.js';
import { ApiError } from '../utils/ApiError.js';
import { objectId, pagination } from '../utils/adminValidation.js';
import { id, meetingDate, responseHoursWithoutFriday } from '../utils/meetingRules.js';
import { requireMeetingRole } from './advisingMeetingService.js';

export async function unansweredConversations(actor, now = new Date()) {
  requireMeetingRole(actor, ['Advisor', 'Coordinator']);
  const threads = await ChatThread.find({ sequence: { $gt: 0 }, ...(actor.role === 'Advisor' ? { advisor: actor._id } : {}) })
    .populate('student', 'fullName studentId assignedAdvisor advisorAssignmentVersion role isActive')
    .populate('advisor', 'fullName email role isActive isAdvisingActive').lean();
  const current = threads.filter(thread => thread.student?.role === 'Advising Student' && thread.student.isActive && thread.advisor?.isActive
    && thread.advisor.isAdvisingActive !== false && id(thread.student.assignedAdvisor) === id(thread.advisor)
    && (thread.student.advisorAssignmentVersion || 0) === thread.assignmentVersion);
  const messages = await ChatMessage.find({ thread: { $in: current.map(thread => thread._id) } }).select('thread sender sequence createdAt').sort({ sequence: -1 }).lean();
  const byThread = new Map();
  for (const message of messages) {
    const key = id(message.thread);
    if (!byThread.has(key)) byThread.set(key, []);
    byThread.get(key).push(message);
  }
  const result = [];
  for (const thread of current) {
    const rows = byThread.get(id(thread)) || [], lastReply = rows.find(message => id(message.sender) === id(thread.advisor))?.sequence || 0;
    const waiting = rows.filter(message => id(message.sender) === id(thread.student) && message.sequence > lastReply).at(-1);
    if (!waiting) continue;
    const unansweredHours = responseHoursWithoutFriday(waiting.createdAt, now);
    result.push({ threadId: id(thread), student: { id: id(thread.student), fullName: thread.student.fullName, studentId: thread.student.studentId },
      advisor: { id: id(thread.advisor), fullName: thread.advisor.fullName, email: thread.advisor.email },
      waitingSince: waiting.createdAt, unansweredHours, overdue: unansweredHours >= 48,
    });
  }
  return result.sort((a, b) => +a.waitingSince - +b.waitingSince);
}

export async function meetingOversight(actor, query = {}, now = new Date()) {
  requireMeetingRole(actor, ['Coordinator']);
  const from = query.from ? meetingDate(query.from) : now, to = query.to ? meetingDate(query.to) : new Date(+from + 7 * 86400000);
  if (to <= from || +to - +from > 367 * 86400000) throw new ApiError(400, 'Choose an increasing date range of at most one year.');
  const advisorFilter = query.advisorId ? { advisor: objectId(query.advisorId) } : {};
  const [advisors, slots, term, messages] = await Promise.all([
    User.find({ role: 'Advisor', isActive: true, isAdvisingActive: { $ne: false }, ...(query.advisorId ? { _id: objectId(query.advisorId) } : {}) }).select('fullName email').sort({ fullName: 1 }).lean(),
    MeetingSlot.find({ published: true, startsAt: { $gte: from, $lt: to }, ...advisorFilter }).select('advisor bookedMeeting').lean(),
    AcademicTerm.findOne({ isCurrent: true }).select('name academicYear season').lean(), unansweredConversations(actor, now),
  ]);
  const missed = term ? await AdvisingMeeting.aggregate([{ $match: { term: term._id, status: 'Did Not Attend', ...advisorFilter } },
    { $group: { _id: '$student', missed: { $sum: 1 } } }, { $match: { missed: { $gte: 3 } } }, { $sort: { missed: -1 } }]) : [];
  const students = await User.find({ _id: { $in: missed.map(row => row._id) } }).select('fullName studentId assignedAdvisor').populate('assignedAdvisor', 'fullName').lean();
  const byStudent = new Map(students.map(student => [id(student), student]));
  return { from, to, term, missedThreshold: 3, unansweredThreshold: 48, excludedResponseDays: ['Friday'],
    workloads: advisors.map(advisor => {
      const available = slots.filter(slot => id(slot.advisor) === id(advisor)), booked = available.filter(slot => slot.bookedMeeting).length;
      return { advisor: { id: id(advisor), fullName: advisor.fullName, email: advisor.email }, published: available.length, booked, free: available.length - booked,
        status: !available.length ? 'No availability published' : booked === available.length ? 'Fully booked' : 'Available' };
    }),
    repeatedAbsences: missed.map(row => ({ student: { id: id(row._id), fullName: byStudent.get(id(row._id))?.fullName || 'Unavailable student',
      studentId: byStudent.get(id(row._id))?.studentId, advisorName: byStudent.get(id(row._id))?.assignedAdvisor?.fullName }, missed: row.missed })),
    unanswered: messages.filter(message => !query.advisorId || message.advisor.id === query.advisorId),
  };
}

export async function coordinatorConversations(actor, query = {}) {
  requireMeetingRole(actor, ['Coordinator']);
  const { page, limit } = pagination(query), filter = { sequence: { $gt: 0 } };
  if (query.studentId) filter.student = objectId(query.studentId);
  if (query.advisorId) filter.advisor = objectId(query.advisorId);
  const [items, total] = await Promise.all([
    ChatThread.find(filter).populate('student', 'fullName studentId assignedAdvisor advisorAssignmentVersion').populate('advisor', 'fullName email')
      .sort({ lastMessageAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(), ChatThread.countDocuments(filter),
  ]);
  return { items: items.map(thread => ({ id: id(thread), student: { id: id(thread.student), fullName: thread.student?.fullName, studentId: thread.student?.studentId },
    advisor: { id: id(thread.advisor), fullName: thread.advisor?.fullName }, lastMessageAt: thread.lastMessageAt,
    archived: id(thread.student?.assignedAdvisor) !== id(thread.advisor) || (thread.student?.advisorAssignmentVersion || 0) !== thread.assignmentVersion,
  })), total, page, limit };
}

export async function coordinatorConversationMessages(actor, threadId, query = {}) {
  requireMeetingRole(actor, ['Coordinator']);
  const thread = await ChatThread.findById(objectId(threadId)).populate('student advisor', 'fullName').lean();
  if (!thread) throw new ApiError(404, 'Conversation not found.');
  const filter = { thread: thread._id };
  if (query.before !== undefined) {
    if (!/^\d+$/.test(query.before) || !Number.isSafeInteger(Number(query.before))) throw new ApiError(400, 'Invalid message cursor.');
    filter.sequence = { $lt: Number(query.before) };
  }
  const rows = await ChatMessage.find(filter).sort({ sequence: -1 }).limit(41).lean();
  return { messages: rows.slice(0, 40).reverse().map(message => ({ id: id(message), sequence: message.sequence, text: message.text,
    senderName: id(message.sender) === id(thread.advisor) ? thread.advisor?.fullName : thread.student?.fullName, createdAt: message.createdAt })), more: rows.length > 40 };
}
