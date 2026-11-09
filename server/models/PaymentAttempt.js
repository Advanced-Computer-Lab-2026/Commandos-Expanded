import mongoose from 'mongoose';

const paymentAttemptSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  request: { type: mongoose.Schema.Types.ObjectId, ref: 'ExtraHoursRequest', required: true },
  attemptNumber: { type: Number, required: true },
  provider: { type: String, enum: ['Wallet', 'Sandbox Gateway'], required: true },
  status: { type: String, enum: ['Pending', 'Completed', 'Failed', 'Cancelled'], required: true },
  transactionReference: { type: String },
  failureReason: { type: String },
  attemptedAt: { type: Date, required: true },
}, { timestamps: true });

paymentAttemptSchema.index({ request: 1, attemptNumber: 1 }, { unique: true });
export default mongoose.model('PaymentAttempt', paymentAttemptSchema);
