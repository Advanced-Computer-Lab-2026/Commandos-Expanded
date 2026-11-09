import mongoose from 'mongoose';
import { termDeadlineHooks } from '../utils/termDeadlineHooks.js';

const assignedSlotSchema = new mongoose.Schema({
  course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  courseOffering: { type: mongoose.Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
  slotId: { type: mongoose.Schema.Types.ObjectId, required: true },
  componentType: { type: String, enum: ['lecture', 'tutorial', 'lab'], required: true },
  major: { type: String, enum: ['CS','DMET','Both'] },
  groupNumber: String,
        tutorialNumber: String,
  day: String,
  startTime: String,
  endTime: String,
  room: String,
  capacityReserved: Boolean, // Explicit reservation by the draft slot editor.
});

const scheduleSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    scheduleType: { type: String, enum: ['Standard', 'Advising'], required: true },
    sourceTemplate: { type: mongoose.Schema.Types.ObjectId, ref: 'ScheduleTemplate', default: null },
    status: {
      type: String,
      enum: ['Draft', 'Ready for Student Review', 'Processed', 'Reopened'],
      default: 'Draft',
    }, // Req 31, 80, 81, 82[cite: 3]
    version: { type: Number, default: 1 }, // Req 123 audit version[cite: 3]
    studyGroup: { type: String },
    tutorialNumber: { type: String },

    selectedCourses: [
      {
        course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course' },
        courseCode: String,
        courseName: String,
        creditHours: Number,
        isMandatory: { type: Boolean, default: false },
        isBachelorProject: { type: Boolean, default: false }, // Req 60[cite: 3]
        extraHoursRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'ExtraHoursRequest' },
        bachelorSeason: { type: String, enum: ['Winter', 'Spring', null], default: null }, //[cite: 3]
      },
    ],
    assignedSlots: [assignedSlotSchema],

    // Credit Hour Calculation Engine[cite: 3]
    totalRegisteredHours: { type: Number, default: 0 },
    allowedCreditHours: { type: Number, required: true },
    extraCreditHours: { type: Number, default: 0 },
    remainingCreditHours: { type: Number, default: 0 },

    validationIssues: [{ type: String }], // Missing mandatory, clash, capacity (Req 79)[cite: 3]
    reopeningReason: { type: String, default: null }, // Req 82, 123[cite: 3]
    processedAt: { type: Date, default: null },
    processedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

scheduleSchema.index({ student: 1, term: 1 }, { unique: true });

termDeadlineHooks(scheduleSchema, 'advising');
export default mongoose.model('Schedule', scheduleSchema);
