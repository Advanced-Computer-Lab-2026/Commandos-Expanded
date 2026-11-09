import User from '../models/User.js';
import Notification from '../models/Notification.js';

export async function notifyAssignedAdvisorOfSlotChange({ request, event, session }) {
  if (!['submitted', 'withdrawn'].includes(event)) throw new Error('Invalid advisor slot-change event');
  const student = await User.findOne({ _id: request.student, role: 'Advising Student' })
    .select('fullName studentId assignedAdvisor').session(session ?? null).lean();
  if (!student?.assignedAdvisor) return;
  const advisor = await User.findOne({ _id: student.assignedAdvisor, role: 'Advisor', isActive: true, isAdvisingActive: true })
    .select('_id').session(session ?? null).lean();
  if (!advisor) return;
  await Notification.updateOne({ recipientId: advisor._id, eventKey: `advisor:slot-${event}:${request._id}` }, { $setOnInsert: {
    category: 'Slot Change', title: event === 'submitted' ? 'Assigned student submitted a slot-change request' : 'Assigned student withdrew a slot-change request',
    message: `${student.fullName}${student.studentId ? ` (${student.studentId})` : ''} ${event === 'submitted' ? 'submitted' : 'withdrew'} a slot-change request.`,
    actionLink: '/advisor/slot-changes', isRead: false,
  } }, { upsert: true, session });
}
