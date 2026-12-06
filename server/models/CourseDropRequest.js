import mongoose from 'mongoose';

const courseDropRequestSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    reason: { type: String, required: true, trim: true, maxlength: 2000 },
    status: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Pending' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

courseDropRequestSchema.index(
  { student: 1, course: 1, term: 1 },
  { unique: true, partialFilterExpression: { status: 'Pending' } }
);
courseDropRequestSchema.index({ student: 1, term: 1, createdAt: -1 });

export default mongoose.model('CourseDropRequest', courseDropRequestSchema);
