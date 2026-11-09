import mongoose from 'mongoose';
import User from '../models/User.js';
import Notification from '../models/Notification.js';

const types = {
  graduationPlan: { category: 'Graduation Plan', title: 'Graduation plan submitted', link: '/coordinator/graduation-plans' },
  exitExam: { category: 'Exit Exam', title: 'Exit-exam request requires action', link: '/coordinator/exit-exams' },
  mandatoryRemoval: { category: 'Mandatory Removal', title: 'Mandatory-course removal requires action', link: '/coordinator/mandatory-removal-requests' },
  // The owning workflows must supply their implemented review route before integration.
  extraHours: { category: 'Extra Hours', title: 'Extra-hours request requires action' },
  financialReversal: { category: 'Financial Reversal', title: 'Financial-reversal request requires action' },
};

// Call inside the request's transaction, once it enters a coordinator-actionable state.
// revision must change for a genuine resubmission of the same request.
export async function notifyCoordinators({ type, requestId, studentId, revision = 'submitted', actionLink, session }) {
  const spec = types[type];
  if (!spec || !mongoose.isValidObjectId(requestId) || !mongoose.isValidObjectId(studentId)
    || typeof revision !== 'string' || !revision.trim()) throw new Error('Invalid coordinator notification event');
  const link = actionLink ?? spec.link;
  if (typeof link !== 'string' || !link.startsWith('/coordinator/') || link.includes('\\') || /[\r\n]/.test(link)) {
    throw new Error('A local coordinator review route is required');
  }
  const student = await User.findById(studentId).select('fullName studentId').session(session ?? null).lean();
  if (!student) throw new Error('Notification student not found');
  const recipients = await User.find({ role: 'Coordinator', isActive: true }).select('_id').session(session ?? null).lean();
  const eventKey = `coordinator:${type}:${requestId}:${revision}`;
  for (const recipient of recipients) {
    await Notification.updateOne({ recipientId: recipient._id, eventKey }, { $setOnInsert: {
      category: spec.category, title: spec.title,
      message: `${student.fullName}${student.studentId ? ` (${student.studentId})` : ''}: ${spec.title.toLowerCase()}.`,
      actionLink: link, isRead: false,
    } }, { upsert: true, session });
  }
}
