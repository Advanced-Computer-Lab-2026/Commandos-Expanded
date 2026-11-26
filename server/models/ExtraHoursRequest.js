import mongoose from 'mongoose';

const extraHoursRequestSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },

    requestedCourses: [
      {
        course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course' },
        courseCode: String,
        courseName: String,
        creditHours: Number,
        extraCreditHours: Number,
        isRepeated: Boolean, // Repeated = 1,000 EGP/hr; New = 800 EGP/hr (Req 83)[cite: 3]
        pricePerHour: { type: Number, required: true },
        subtotal: { type: Number, required: true },
      },
    ],
    totalRequestedHours: { type: Number, required: true },
    plannedOrdinaryHours: { type: Number, min: 0, max: 34 },
    plannedSemesterLoad: { type: Number, min: 0, max: 34 },
    totalCost: { type: Number, required: true },
    eligibilitySnapshot: { type: mongoose.Schema.Types.Mixed, default: null },

    coordinatorDecision: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected'],
      default: 'Pending',
    }, // Req 84, 87[cite: 3]
    coordinatorResponseNote: { type: String, default: '' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },

    // Financial Settlement State Machine[cite: 3]
    settlementStatus: {
      type: String,
      enum: [
        'Awaiting Coordinator Approval',
        'Awaiting Payment Choice',
        'Paid',
        'Deferred to Next Installment',
        'Failed',
        'Cancelled',
        'Refunded',
      ],
      default: 'Awaiting Coordinator Approval',
    }, // Req 86, 95[cite: 3]
    settlementOption: {
      type: String,
      enum: ['None', 'Wallet', 'Payment Gateway', 'Deferred Installment'],
      default: 'None',
    },
    isHoursActivated: { type: Boolean, default: false }, // Activated only after payment/deferred confirmation[cite: 3]
    paymentChoice: { type: String, enum: ['Pay Now', 'Defer'], default: null },
    nextInstallmentTerm: { type: String, default: null },
    nextInstallment: { type: mongoose.Schema.Types.ObjectId, ref: 'UniversityInstallment', default: null },
  },
  { timestamps: true }
);

export default mongoose.model('ExtraHoursRequest', extraHoursRequestSchema);
