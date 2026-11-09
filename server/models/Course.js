import mongoose from 'mongoose';

const courseSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true }, // e.g. "CSEN 102"[cite: 3]
    name: { type: String, required: true, trim: true },
    // Catalogue deletion preserves this record for populated historical references.
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date },
    creditHours: { type: Number, required: true },
    lectureHours: { type: Number, default: 0 },
    tutorialHours: { type: Number, default: 0 },
    labHours: { type: Number, default: 0 },
    totalHours: { type: Number, required: true },
    courseType: { type: String, enum: ['core', 'elective', 'huma'], required: true }, //[cite: 3]
    faculty: { type: String, default: 'MET' },
    facultyMajor: { type: String, trim: true, uppercase: true, enum: ['CS', 'CSEN', 'MET', 'DMET', 'BOTH', 'CSEN/DMET', 'MET/DMET', 'MET/CSEN', 'MET/CS'] },
    major: { type: String, enum: ['CS', 'DMET', 'Both', 'None'], default: 'Both' },
    recommendedSemester: { type: Number, min: 1, max: 10 },
    offeringSeason: { type: String, enum: ['Winter', 'Spring', 'Summer', 'Both', 'All'], required: true }, //[cite: 3]
    prerequisites: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }], //[cite: 3]
    prerequisiteCodes: [{ type: String }], // Cached code array for fast validation[cite: 3]
  },
  { timestamps: true }
);

export default mongoose.model('Course', courseSchema);
