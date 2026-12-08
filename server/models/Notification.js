import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  recipientId: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'User', 
    required: true, 
    index: true 
  },
  category: { 
    type: String, 
    enum: [
      'Schedule Swap', 'Slot Change', 'Schedule Processed', 
      'Schedule Reopened', 'Extra Hours', 'Payment Confirmation', 
      'Refund', 'Graduation Plan', 'Exit Exam', 'Probation Warning', 
      'Deadline Reminder', 'Advisor Assignment', 'Mandatory Removal', 'Financial Reversal', 'Schedule Review', 'Deferred Charge', 'Course Drop', 'Advising Chat', 'Advising Meeting'
    ] 
  },
  title: { type: String, required: true },
  message: { type: String, required: true },
  actionLink: { type: String, default: null },
  eventKey: { type: String },
  isRead: { type: Boolean, default: false, index: true },
  createdAt: { type: Date, default: Date.now, index: true }
}, { timestamps: true });

// Support recipient-scoped pagination and unread counts without scanning all notifications.
notificationSchema.index({ recipientId: 1, createdAt: -1, _id: -1 });
notificationSchema.index({ recipientId: 1, isRead: 1 });
notificationSchema.index({ recipientId: 1, eventKey: 1 }, { unique: true, partialFilterExpression: { eventKey: { $type: 'string' } } });

export default mongoose.model('Notification', notificationSchema);
