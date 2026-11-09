import mongoose from 'mongoose';

const paymentAttemptSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  request: { type: mongoose.Schema.Types.ObjectId, ref: 'ExtraHoursRequest', required: true },
  attemptNumber: { type: Number, required: true },
  provider: { type: String, enum: ['Paymob', 'Wallet'], required: true },
  status: { type: String, enum: ['Pending', 'Completed', 'Failed', 'Cancelled'], required: true },
  transactionReference: { type: String },
  gatewayReference: { type: String },
  gatewayOrderId: { type: String },
  providerTransactionId: { type: String },
  failureReason: { type: String },
  attemptedAt: { type: Date, required: true },
}, { timestamps: true });

paymentAttemptSchema.index({ request: 1, attemptNumber: 1 }, { unique: true });
paymentAttemptSchema.index({ gatewayReference: 1 }, { unique: true, sparse: true });
paymentAttemptSchema.index({ providerTransactionId: 1 }, { unique: true, sparse: true });
export default mongoose.model('PaymentAttempt', paymentAttemptSchema);
