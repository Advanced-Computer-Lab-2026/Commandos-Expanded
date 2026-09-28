import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    type: {
      type: String,
      enum: [
        'Swap',
        'SlotChange',
        'ScheduleReview',
        'ScheduleProcessed',
        'ScheduleReopened',
        'ExtraHours',
        'Payment',
        'GraduationPlan',
        'ExitExam',
        'ProbationWarning',
        'DeadlineReminder',
        'AdvisorAssignment',
      ],
      required: true,
    }, // Req 117, 118, 119, 120[cite: 3]
    link: { type: String, default: '' },
    isRead: { type: Boolean, default: false }, // Req 5[cite: 3]
  },
  { timestamps: true }
);

export default mongoose.model('Notification', notificationSchema);