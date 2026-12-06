import User from '../models/User.js';
import Notification from '../models/Notification.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';

const extraHoursEvents = new Set(['extraHours', 'payment', 'deferred', 'refund', 'financialReversal']);

const events = {
  swapOpen: ['Normal Student', 'Schedule Swap', 'Schedule swap request open', '/student/swap'],
  swapAvailable: ['Normal Student', 'Schedule Swap', 'A schedule swap is available', '/student/swap'],
  swapCompleted: ['Normal Student', 'Schedule Swap', 'Schedule swap completed', '/student/swap'],
  reviewReady: ['Advising Student', 'Schedule Review', 'Your schedule is ready for review', '/student/schedule'],
  slotDecision: ['Advising Student', 'Slot Change', 'Slot-change request decided', '/student/request-slot-change'],
  courseDropDecision: ['Advising Student', 'Course Drop', 'Course drop request decided', '/student/schedule'],
  processed: [null, 'Schedule Processed', 'Your schedule has been processed', '/student/schedule'],
  reopened: ['Advising Student', 'Schedule Reopened', 'Your schedule has been reopened', '/student/dashboard'],
  extraHours: [null, 'Extra Hours', 'Extra-hours request decided', '/student/extra-hours-payment'],
  payment: [null, 'Payment Confirmation', 'Payment confirmed', '/student/extra-hours-payment'],
  deferred: [null, 'Deferred Charge', 'Deferred charge confirmed', '/student/extra-hours-payment'],
  refund: [null, 'Refund', 'Refund confirmed', '/student/wallet'],
  financialReversal: [null, 'Financial Reversal', 'Financial-reversal decision', '/student/extra-hours-payment'],
  graduationPlan: ['Advising Student', 'Graduation Plan', 'Graduation-plan decision', '/student/graduation-plan'],
  exitExam: ['Advising Student', 'Exit Exam', 'Exit-exam decision', '/student/graduation-plan'],
};

// Internal integration contract: invoke in the transaction recording the owner's action.
export async function notifyStudent({ studentId, event, sourceId, revision = '1', message, session }) {
  const spec = events[event];
  if (!spec || !sourceId || typeof message !== 'string' || !message.trim()) throw new Error('Invalid student notification event');
  const student = await User.findById(studentId).select('role isActive').session(session ?? null).lean();
  if (!student?.isActive || !['Normal Student', 'Advising Student'].includes(student.role) || (spec[0] && student.role !== spec[0])) return;
  if (student.role === 'Normal Student' && extraHoursEvents.has(event)
    && !await ExtraHoursRequest.exists({student: studentId}).session(session ?? null)) return;
  await Notification.updateOne({ recipientId: studentId, eventKey: `student:${event}:${sourceId}:${revision}` },
    { $setOnInsert: { category: spec[1], title: spec[2], message, actionLink: spec[3], isRead: false } }, { upsert: true, session });
}
