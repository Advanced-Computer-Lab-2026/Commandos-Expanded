import mongoose from 'mongoose';

const scheduleTemplateSchema = new mongoose.Schema(
  {
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    major: { type: String, enum: ['CS', 'DMET'], required: true },
    semester: { type: Number, required: true, min: 1, max: 10, validate: Number.isInteger },
    studyGroup: { type: String, required: true, trim: true, uppercase: true, maxlength: 50 }, // e.g., "G14"
    courseIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }],
    courseCodes: [{ type: String }], // Cached code set for swap validation (Req 34, 37)[cite: 3]
    slots: [
      {
        course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course' },
        courseOffering: { type: mongoose.Schema.Types.ObjectId, ref: 'CourseOffering' },
        slotId: { type: mongoose.Schema.Types.ObjectId },
        componentType: { type: String, enum: ['lecture', 'tutorial', 'lab'] },
        major: { type: String, enum: ['CS','DMET','Both'] },
  groupNumber: String,
        tutorialNumber: String,
        day: String,
        startTime: String,
        endTime: String,
        room: String,
      },
    ],
    isPublished: { type: Boolean, default: false },
  },
  { timestamps: true, optimisticConcurrency: true }
);

scheduleTemplateSchema.index({ term: 1, major: 1, semester: 1, studyGroup: 1 }, { unique: true });

export default mongoose.model('ScheduleTemplate', scheduleTemplateSchema);