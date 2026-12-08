import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      validate: {
        validator: function (v) {
          // Advisor, Coordinator, Administrator: @guc.edu.eg | Students: @student.guc.edu.eg
          return /^[a-zA-Z0-9._%+-]+@(guc\.edu\.eg|student\.guc\.edu\.eg)$/.test(v);
        },
        message: 'Email must be a valid @guc.edu.eg or @student.guc.edu.eg address',
      },
    },
    password: { type: String, required: true },
    role: {
      type: String,
      enum: ['Normal Student', 'Advising Student', 'Advisor', 'Coordinator', 'Administrator'],
      required: false,
    },
    isActive: { type: Boolean, default: true }, // Deactivation blocks login without deleting history
    isAdvisingActive: { type: Boolean, default: function () { return this.role === 'Advisor'; } }, // Advisor accounts join the roster by default; removal explicitly sets false.

    // Student Identification & Demographics
    studentId: { type: String, match: /^\d{2}-\d{4,5}$/ }, // e.g. "64-12345"
    studentType: { type: String, enum: ['Normal Student', 'Advising Student'] },
    major: { type: String, enum: ['CS', 'DMET', null] },
    faculty: { type: String, default: 'MET' },
    currentSemester: { type: Number, min: 1, validate: { validator: Number.isSafeInteger, message: 'Current semester must be a positive whole number.' } },
    gpa: { type: Number, min: 0.7, max: 5.0 }, // GUC Scale: >= 3.70 is probation
    academicStanding: {
      type: String,
      enum: ['Good Academic Standing', 'Probation'],
      default: 'Good Academic Standing',
    },
    consecutiveProbationCount: { type: Number, default: 0 }, // Req 118: warning on 2 consecutive
    // Explicit evaluation opt-in; ordinary Req 118 warnings remain deduplicated by assessment.
    probationEmailOnLogin: { type: Boolean, default: false, select: false },
    probationAssessmentTerm: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', default: null },
    advisorAssignmentVersion: { type: Number, default: 0 },
    chatMessageFence: { type: Number, default: 0, select: false },
    meetingFence: { type: Number, default: 0, select: false },
    assignedAdvisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, // Req 14, 15
    studyGroup: { type: String }, // e.g. "G14"

    // Workflow Engine & Blocking Steps
    workflowStatus: {
      type: String,
      enum: [
        // Normal Student statuses
        'Schedule Assigned',
        'Swap Request Open',
        'Swap Completed',
        'Swap Withdrawn',
        'Swap Expired',
        // Advising Student statuses
        'Not Started',
        'Draft',
        'Ready for Student Review',
        'Change Request Pending',
        'Pending Approval',
        'Awaiting Payment Choice',
        'Deferred to Next Installment',
        'Ready to Process',
        'Processed',
        'Reopened',
      ],
      default: function () { return this.role === 'Advising Student' ? 'Not Started' : undefined; },
    },
    blockingStep: { type: String, default: 'None' }, // Req 6, 122
    advisingReasons: [
      {
        type: String,
        enum: [
          'Probation',
          'More than two failed courses in a season',
          'Unattended courses',
          'Undeclared CS or DMET major',
          'Transfer from another major/university',
        ],
      },
    ], // Req 59

    // Academic Rules & Hours
    creditHourAllowance: { type: Number, default: 34 }, // System-calculated (Req 59)
    bachelorProjectEligibility: { type: Boolean, default: false }, // Semesters 1-6 + RPW/English (Req 59)[cite: 3]
    walletBalance: { type: Number, default: 0.0 }, // Req 89[cite: 3]

    // Academic History Cache[cite: 3]
    academicResults: [{
      course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course' },
      courseCode: { type: String, required: true },
      courseName: String,
      grade: { type: String, required: true },
      academicYear: { type: String, required: true },
      season: { type: String, enum: ['Winter', 'Spring', 'First Makeup', 'Second Makeup', 'Summer'], required: true },
      creditHours: { type: Number, min: 0, required: true },
      outcome: { type: String, enum: ['Passed', 'Failed', 'Incomplete', 'Withdrawn', 'Unattended'], required: true },
    }], // Each attended attempt retains its year, season and outcome, including makeup attempts.
    completedCourses: [
      {
        course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course' },
        courseCode: String,
        grade: String,
        academicYear: String,
        season: String,
        creditHours: Number,
      },
    ], // Req 54, 55[cite: 3]
    failedCourses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }], // Req 61[cite: 3]
    unattendedCourses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }], // Req 61[cite: 3]

    // Authentication & Integration[cite: 3]
    // Reset metadata is private and must be explicitly selected by the reset service.
    resetPasswordOTP: { type: String, select: false },
    resetPasswordExpires: { type: Date, select: false },
    resetPasswordChallenge: { type: String, select: false },
    resetPasswordAttempts: { type: Number, default: 0, select: false },
    resetPasswordLastSentAt: { type: Date, select: false },
    sessionVersion: { type: Number, default: 0, select: false },
    calendarSync: {
      provider: { type: String, enum: ['Google', 'Outlook', null], default: null },
      accessToken: { type: String, select: false }, // Legacy only; new connections use encrypted CalendarConnection credentials.
      refreshToken: { type: String, select: false },
      lastSyncedAt: Date,
    }, // Req 116[cite: 3]
  },
  { timestamps: true }
);

// Advisor lookups: students per advisor (Req 14, 12) and the advisor roster (Req 11)
userSchema.index({ assignedAdvisor: 1 });
userSchema.index({ role: 1, isAdvisingActive: 1 });

export default mongoose.model('User', userSchema);
