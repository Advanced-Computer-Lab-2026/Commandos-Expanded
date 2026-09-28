import mongoose from 'mongoose';

const academicTermSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true }, // e.g., "Winter 2026"[cite: 3]
    academicYear: { type: String, required: true }, // e.g., "2026/2027"[cite: 3]
    season: { type: String, enum: ['Winter', 'Spring', 'Summer'], required: true }, //[cite: 3]
    termStartDate: { type: Date, required: true },
    termEndDate: { type: Date, required: true },
    teachingStartDate: { type: Date, required: true },
    teachingEndDate: { type: Date, required: true },
    advisingDeadline: { type: Date, required: true }, // Actions blocked after this date[cite: 3]
    normalStudentSwapDeadline: { type: Date, required: true }, // Swaps blocked after this date[cite: 3]
    isCurrent: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export default mongoose.model('AcademicTerm', academicTermSchema);