import mongoose from 'mongoose';

const activityLogSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    studentId: { type: String, required: true }, // Filterable/searchable string[cite: 3]
    action: {
      type: String,
      enum: [
        'Schedule Created',
        'Schedule Updated',
        'Marked Ready for Student Review',
        'Schedule Processed',
        'Schedule Reopened',
        'Slot Change Approved',
        'Advisor Assigned',
        'Advisor Removed',
      ],
      required: true,
    }, // Req 123[cite: 3]
    scheduleVersion: { type: Number, required: true },
    staffMember: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    staffFullName: { type: String, required: true },
    staffEmail: { type: String, required: true },
    staffRole: { type: String, required: true },
    reopeningReason: { type: String, default: null }, // Required when action is 'Schedule Reopened'[cite: 3]
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    actionDate: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

activityLogSchema.index({ studentId: 1, action: 1, actionDate: -1 });
activityLogSchema.index({ student: 1, actionDate: -1 }); // student detail recent activity (Req 9)

export default mongoose.model('ActivityLog', activityLogSchema);