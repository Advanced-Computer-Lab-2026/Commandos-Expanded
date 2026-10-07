import mongoose from 'mongoose';
import { termDeadlineHooks } from '../utils/termDeadlineHooks.js';

const studentPreferenceSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    preferredDays: [{ type: String }], // e.g. ["Sunday", "Tuesday"][cite: 3]
    avoidedDays: [{ type: String }],
    preferredTimeRanges: [
      {
        startTime: String, // "08:30"
        endTime: String, // "13:45"
      },
    ],
    avoidedTimeRanges: [
      {
        startTime: String,
        endTime: String,
      },
    ],
    preferredGroups: [{ type: String }],
    desiredDaysOff: [{ type: String }],
    priorityRank: { type: Number, default: 1 },
    // Category ranking belongs to the same atomic submission as its values.
    // Undefined preserves the distinction between legacy unranked and empty submissions.
    priorityOrder: { type: [String], default: undefined },
    optionalNote: { type: String, default: '' },
  },
  { timestamps: true }
);

studentPreferenceSchema.index({ student: 1, term: 1 }, { unique: true });

termDeadlineHooks(studentPreferenceSchema, 'preference');
export default mongoose.model('StudentPreference', studentPreferenceSchema);
