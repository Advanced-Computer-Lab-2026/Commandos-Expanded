import mongoose from 'mongoose';

const paymentAttemptSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  request: { type: mongoose.Schema.Types.ObjectId, ref: 'ExtraHoursRequest', required: true },
  attemptNumber: { type: Number, required: true },
  provider: { type: String, enum: ['Wallet', 'Sandbox Gateway', 'Paymob'], required: true },
  status: { type: String, enum: ['Pending', 'Completed', 'Failed', 'Cancelled'], required: true },
  transactionReference: { type: String },
  gatewayReference: String,
  gatewayOrderId: String,
  gatewayIntegrationId: Number,
  gatewayAmountCents: Number,
  providerTransactionId: String,
  failureReason: { type: String },
  attemptedAt: { type: Date, required: true },
}, { timestamps: true });

paymentAttemptSchema.index({ request: 1, attemptNumber: 1 }, { unique: true });
paymentAttemptSchema.index({ gatewayOrderId: 1 }, { unique: true, sparse: true });
paymentAttemptSchema.index({ providerTransactionId: 1 }, { unique: true, sparse: true });
export default mongoose.model('PaymentAttempt', paymentAttemptSchema);
