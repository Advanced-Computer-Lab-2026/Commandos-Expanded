import mongoose from 'mongoose';

const graduationTermSchema = new mongoose.Schema({
  termSeason: { type: String, enum: ['Winter', 'Spring', 'Summer'], required: true }, //[cite: 3]
  academicYear: { type: String, required: true }, // e.g. "2026/2027"
  courses: [
    {
      course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course' },
      courseCode: String,
      creditHours: Number,
      isExitExam: { type: Boolean, default: false }, // Approved single course exit exam (Req 103)[cite: 3]
    },
  ],
  totalCreditHours: { type: Number, required: true },
});

const coordinatorDecisionSchema = new mongoose.Schema({
  decision: { type: String, enum: ['Accepted', 'Rejected'], required: true },
  note: { type: String, required: true },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  reviewedAt: { type: Date, required: true },
  submittedAt: { type: Date, default: null },
  termsPlan: { type: [graduationTermSchema], default: undefined },
});

const graduationPlanSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // Private to this advisor while draft[cite: 3]
    status: {
      type: String,
      enum: ['Private Draft', 'Submitted', 'Accepted', 'Rejected'],
      default: 'Private Draft',
    }, // Req 106, 110, 113[cite: 3]
    termsPlan: [graduationTermSchema],
    coordinatorNote: { type: String, default: '' },
    coordinatorDecision: { type: String, enum: ['Accepted', 'Rejected'], default: null },
    decisionHistory: { type: [coordinatorDecisionSchema], default: [] },
    submittedAt: { type: Date, default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export default mongoose.model('GraduationPlan', graduationPlanSchema);
