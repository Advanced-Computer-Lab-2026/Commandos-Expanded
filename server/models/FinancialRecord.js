import mongoose from 'mongoose';

const financialRecordSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    request: { type: mongoose.Schema.Types.ObjectId, ref: 'ExtraHoursRequest', required: true },
    amount: { type: Number, required: true },
    recordType: {
      type: String,
      enum: ['Payment Receipt', 'Deferred-Payment Confirmation', 'Refund', 'Charge Cancellation'],
      required: true,
    }, // Req 94, 102[cite: 3]
    settlementOption: {
      type: String,
      enum: ['Wallet', 'Payment Gateway', 'Deferred Installment'],
      required: true,
    },
    transactionReference: { type: String }, // e.g., "TXN-1727419200"[cite: 3]
    deferredChargeReference: { type: String }, // e.g., "DEF-1727419200"[cite: 3]
    linkedInstallmentTerm: { type: String }, // Next university installment[cite: 3]
    linkedInstallment: { type: mongoose.Schema.Types.ObjectId, ref: 'UniversityInstallment', default: null },
    status: {
      type: String,
      enum: ['Completed', 'Deferred', 'Refunded', 'Cancelled'],
      default: 'Completed',
    }, // Req 98, 102[cite: 3]
    paymentMethod: { type: String },
    confirmationDate: { type: Date },
    reversalReason: { type: String, default: null },
    reversedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reversedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export default mongoose.model('FinancialRecord', financialRecordSchema);
