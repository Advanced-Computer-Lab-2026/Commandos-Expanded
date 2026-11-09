import mongoose from 'mongoose';

const slotSchema = new mongoose.Schema({
  componentType: { type: String, enum: ['lecture', 'tutorial', 'lab'], required: true }, //[cite: 3]
  major: { type: String, enum: ['CS','DMET','Both'] },
  groupNumber: { type: String, required: true, trim: true }, // e.g., "1" or "2"
  tutorialNumber: { type: String, trim: true },
  day: {
    type: String,
    enum: ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    required: true,
  },
  startTime: { type: String, required: true }, // "08:30"
  endTime: { type: String, required: true }, // "10:00"
  room: { type: String, required: true }, //[cite: 3]
  maxCapacity: { type: Number, required: true },
  assignedStudentCount: { type: Number, default: 0 },
  remainingCapacity: { type: Number, required: true }, // Atomically updated (Req 76, 77)[cite: 3]
  instructor: { type: String, default: '' },
});

slotSchema.set('toJSON', { transform(_document, result) { if (result.componentType === 'lecture') delete result.tutorialNumber; return result; } });

const courseOfferingSchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    academicYear: { type: String, required: true },
    season: { type: String, enum: ['Winter', 'Spring', 'Summer'], required: true }, //[cite: 3]
    assignedInstructors: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Instructor' }],
    eligibleMajorGroups: [
      {
        major: { type: String, enum: ['CS', 'DMET', 'Both'] },
        semester: Number,
      },
    ],
    isPublished: { type: Boolean, default: false }, // Only published offerings can be scheduled (Req 27)[cite: 3]
    slots: [slotSchema],
  },
  { timestamps: true }
);

courseOfferingSchema.index({ course: 1, term: 1 }, { unique: true });

export default mongoose.model('CourseOffering', courseOfferingSchema, 'courseOfferings');