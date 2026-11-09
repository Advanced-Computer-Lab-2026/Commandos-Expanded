import mongoose from 'mongoose';
import { termDeadlineHooks } from '../utils/termDeadlineHooks.js';

const slotChangeRequestSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    schedule: { type: mongoose.Schema.Types.ObjectId, ref: 'Schedule', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    componentType: { type: String, enum: ['lecture', 'tutorial', 'lab'], required: true }, //[cite: 3]

    currentSlot: {
      slotId: mongoose.Schema.Types.ObjectId,
      day: String,
      startTime: String,
      endTime: String,
      room: String,
      groupNumber: String,
    },
    approvedReplacementSlot: {
      slotId: mongoose.Schema.Types.ObjectId,
      day: String,
      startTime: String,
      endTime: String,
      room: String,
      groupNumber: String,
    }, // Populated upon approval[cite: 3]

    preferenceNote: { type: String, default: '' }, // Preferred group/day (Req 40)[cite: 3]
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected', 'Withdrawn'],
      default: 'Pending',
    }, // Req 41[cite: 3]
    responseNote: { type: String, default: '' },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

termDeadlineHooks(slotChangeRequestSchema, 'slotChange');
export default mongoose.model('SlotChangeRequest', slotChangeRequestSchema);