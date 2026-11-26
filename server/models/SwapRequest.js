import mongoose from 'mongoose';
import { termDeadlineHooks } from '../utils/termDeadlineHooks.js';

const swapRequestSchema = new mongoose.Schema(
  {
    requesterStudent: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    requesterGroup: { type: String, required: true },
    requesterSchedule: { type: mongoose.Schema.Types.ObjectId, ref: 'Schedule', required: true },
    requesterCourseCodes: [{ type: String, required: true }], // Exact course-code set comparison[cite: 3]
    desiredGroups: [{ type: String, required: true }], // Selected destination group numbers[cite: 3]

    responderStudent: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    responderGroup: { type: String, default: null },

    status: {
      type: String,
      enum: ['Saved', 'Open', 'Completed', 'Withdrawn', 'Expired'],
      default: 'Open',
    }, // Req 38[cite: 3]
    completedAt: { type: Date, default: null },
    withdrawnAt: { type: Date, default: null },
  },
  { timestamps: true }
);

termDeadlineHooks(swapRequestSchema, 'swap');
swapRequestSchema.index({ requesterStudent: 1, term: 1 }, { unique: true, partialFilterExpression: { status: 'Open' } });
export default mongoose.model('SwapRequest', swapRequestSchema);
