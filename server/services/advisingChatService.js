import { ChatMessage, ChatThread, ChatTyping } from '../models/AdvisingChat.js';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import { publishChatChange } from './advisingChatEvents.js';
import { ApiError } from '../utils/ApiError.js';

const studentRole = 'Advising Student';
const PAGE_SIZE = 40;
const studentFields = 'fullName studentId role isActive assignedAdvisor advisorAssignmentVersion';
const advisorFields = 'fullName role isActive isAdvisingActive';
const id = value => String(value ?? '');
const same = (left, right) => id(left) === id(right);
const version = student => student?.advisorAssignmentVersion ?? 0;
const isAdvisor = user => user.role === 'Advisor';
const side = user => isAdvisor(user) ? 'advisor' : 'student';
const otherSide = user => isAdvisor(user) ? 'student' : 'advisor';
const validId = value => typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);
const activeAdvisor = advisor => advisor?.role === 'Advisor' && advisor.isActive && advisor.isAdvisingActive !== false;
const activeStudent = student => student?.role === studentRole && student.isActive;
const matchesAssignment = (thread, student) =>
  activeStudent(student) && same(student.assignedAdvisor, thread.advisor) && version(student) === thread.assignmentVersion;

function notifyKey(threadId) {
  return `advising-chat:${threadId}`;
}

function describeThread(thread, user, student, advisor) {
  const peer = isAdvisor(user) ? student : advisor;
  return {
    id: thread?._id ?? null,
    studentId: student?._id ?? thread.student,
    peerName: peer?.fullName ?? (isAdvisor(user) ? 'Former student' : 'Former advisor'),
    studentNumber: isAdvisor(user) ? student?.studentId : undefined,
    archived: thread ? !(matchesAssignment(thread, student) && activeAdvisor(advisor)) : false,
    unread: thread?.[`${side(user)}Unread`] ?? 0,
    lastMessage: thread?.lastMessage,
    lastMessageAt: thread?.lastMessageAt,
  };
}

export async function listConversations(user) {
  const roleFilter = isAdvisor(user) ? { advisor: user._id } : { student: user._id };
  const threads = await ChatThread.find({ ...roleFilter, sequence: { $gt: 0 } }).sort({ lastMessageAt: -1 }).lean();
  const students = await User.find(isAdvisor(user) ? {
    $or: [{ assignedAdvisor: user._id, role: studentRole, isActive: true }, { _id: { $in: threads.map(thread => thread.student) } }],
  } : { _id: user._id }).select(studentFields).sort({ fullName: 1 }).lean();
  const studentById = new Map(students.map(student => [id(student._id), student]));
  const advisorIds = [...threads.map(thread => thread.advisor), ...students.map(student => student.assignedAdvisor).filter(Boolean)];
  const advisors = isAdvisor(user) ? [user] : await User.find({ _id: { $in: advisorIds } }).select(advisorFields).lean();
  const advisorById = new Map(advisors.map(advisor => [id(advisor._id), advisor]));
  const conversations = threads.map(thread => describeThread(thread, user, studentById.get(id(thread.student)), advisorById.get(id(thread.advisor))));
  const occupied = new Set(conversations.filter(thread => !thread.archived).map(thread => id(thread.studentId)));
  for (const student of students) {
    const advisor = advisorById.get(id(student.assignedAdvisor));
    if (activeStudent(student) && activeAdvisor(advisor) && !occupied.has(id(student._id))) {
      conversations.push(describeThread(null, user, student, advisor));
    }
  }
  return conversations;
}

export async function openConversation(user, requestedStudent) {
  const studentId = isAdvisor(user) ? requestedStudent : id(user._id);
  if (!validId(studentId)) throw new ApiError(400, 'Invalid student.');
  const student = await User.findById(studentId).select(studentFields).lean();
  if (!activeStudent(student) || !student.assignedAdvisor || (isAdvisor(user) && !same(student.assignedAdvisor, user._id))) {
    throw new ApiError(404, 'No current advising conversation was found.');
  }
  const advisor = await User.findById(student.assignedAdvisor).select(advisorFields).lean();
  if (!activeAdvisor(advisor)) throw new ApiError(404, 'No current advising conversation was found.');
  const key = { student: student._id, advisor: advisor._id, assignmentVersion: version(student) };
  let thread;
  try {
    thread = await ChatThread.findOneAndUpdate(key, { $setOnInsert: key }, { upsert: true, returnDocument: 'after' }).lean();
  } catch (error) {
    if (error.code !== 11000) throw error;
    thread = await ChatThread.findOne(key).lean();
  }
  return describeThread(thread, user, student, advisor);
}

async function memberThread(threadId, user, session = null) {
  if (!validId(threadId)) throw new ApiError(404, 'Conversation not found.');
  const thread = await ChatThread.findOne({ _id: threadId, [side(user)]: user._id }).session(session).lean();
  if (!thread) throw new ApiError(404, 'Conversation not found.');
  const student = await User.findById(thread.student).select(studentFields).session(session).lean();
  const advisor = await User.findById(thread.advisor).select(advisorFields).session(session).lean();
  return { thread, student, advisor };
}

function cursor(value) {
  if (typeof value !== 'string' || !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new ApiError(400, 'Invalid message cursor.');
  }
  return Number(value);
}

export async function conversationMessages(user, threadId, query) {
  const { thread, student, advisor } = await memberThread(threadId, user);
  const conversation = describeThread(thread, user, student, advisor);
  const filter = { thread: thread._id, sequence: { $lte: thread.sequence } };
  const forward = query.after !== undefined;
  if (forward) filter.sequence.$gt = cursor(query.after);
  if (query.before !== undefined) filter.sequence.$lt = cursor(query.before);
  const [results, typing] = await Promise.all([
    ChatMessage.find(filter).sort({ sequence: forward ? 1 : -1 }).limit(PAGE_SIZE + 1).lean(),
    !conversation.archived && ChatTyping.exists({ thread: thread._id, sender: thread[otherSide(user)], expiresAt: { $gt: new Date() } }),
  ]);
  const messages = results.slice(0, PAGE_SIZE);
  if (!forward) messages.reverse();
  return {
    conversation, messages, more: results.length > PAGE_SIZE, typing: Boolean(typing),
    peerRead: thread[`${otherSide(user)}Read`], latest: thread.sequence,
  };
}

export async function sendMessage(user, threadId, body) {
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const clientId = body.clientId;
  if (!text || text.length > 2000) throw new ApiError(400, 'Enter a message between 1 and 2,000 characters.');
  if (typeof clientId !== 'string' || !/^[a-z0-9-]{16,64}$/i.test(clientId)) throw new ApiError(400, 'Invalid message ID.');

  const { message, recipients } = await User.db.transaction(async session => {
    const { thread, student, advisor } = await memberThread(threadId, user, session);
    const key = { thread: thread._id, sender: user._id, clientId };
    const previous = await ChatMessage.findOne(key).session(session).lean();
    if (previous) return { message: previous, recipients: [] };
    if (!matchesAssignment(thread, student) || !activeAdvisor(advisor)) throw new ApiError(409, 'This conversation is read-only.');

    // A write to the same student document serializes sending with the existing reassignment transaction.
    await User.updateOne({ _id: student._id }, { $inc: { chatMessageFence: 1 } }, { session, timestamps: false });
    const sequence = thread.sequence + 1;
    const recipient = otherSide(user);
    const recipientId = thread[recipient];
    const [message] = await ChatMessage.create([{ ...key, sequence, text }], { session });
    await ChatThread.updateOne({ _id: thread._id }, {
      $set: { sequence, lastMessage: text, lastMessageAt: message.createdAt },
      $inc: { [`${recipient}Unread`]: 1 },
    }, { session });
    const destination = recipient === 'advisor' ? '/advisor/advising-students' : '/student/profile';
    await Notification.updateOne({ recipientId, eventKey: notifyKey(thread._id) }, {
      $set: {
        category: 'Advising Chat', title: 'New advising message',
        message: 'You have an unread message in Advising Chat.',
        actionLink: `${destination}?chat=${thread._id}`, isRead: false, createdAt: message.createdAt,
      },
    }, { session, upsert: true, timestamps: { createdAt: false, updatedAt: true } });
    return { message, recipients: [user._id, recipientId] };
  });
  publishChatChange(...recipients);
  return message;
}

export async function markConversationRead(user, threadId, value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new ApiError(400, 'Invalid message cursor.');
  const recipients = await User.db.transaction(async session => {
    const { thread } = await memberThread(threadId, user, session);
    const role = side(user);
    const through = Math.min(value, thread.sequence);
    if (through <= thread[`${role}Read`]) return null;
    const unread = through === thread.sequence ? 0 : await ChatMessage.countDocuments({
      thread: thread._id, sender: thread[otherSide(user)], sequence: { $gt: through },
    }).session(session);
    await ChatThread.updateOne({ _id: thread._id }, {
      $set: { [`${role}Read`]: through, [`${role}Unread`]: unread },
    }, { session, timestamps: false });
    if (!unread) await Notification.updateOne({ recipientId: user._id, eventKey: notifyKey(thread._id), isRead: false }, { isRead: true }, { session });
    return [thread.student, thread.advisor];
  });
  if (recipients) publishChatChange(...recipients);
  return Boolean(recipients);
}

export async function setTyping(user, threadId, typing) {
  const { thread, student, advisor } = await memberThread(threadId, user);
  if (!matchesAssignment(thread, student) || !activeAdvisor(advisor)) throw new ApiError(409, 'This conversation is read-only.');
  const key = { thread: thread._id, sender: user._id };
  if (typing) await ChatTyping.updateOne(key, { $set: { expiresAt: new Date(Date.now() + 5500) } }, { upsert: true });
  else await ChatTyping.deleteOne(key);
  publishChatChange(thread[otherSide(user)]);
}
