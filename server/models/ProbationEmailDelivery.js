import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  assessmentTerm: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
  status: { type: String, enum: ['Pending', 'Sending', 'Sent', 'Suppressed'], default: 'Pending' },
  attempts: { type: Number, default: 0 },
  nextAttemptAt: { type: Date, default: Date.now },
  leaseUntil: Date,
  leaseToken: String,
  sentAt: Date,
  lastError: String,
}, { timestamps: true });
schema.index({ student: 1, assessmentTerm: 1 }, { unique: true });
schema.index({ status: 1, nextAttemptAt: 1, leaseUntil: 1 });
export default mongoose.model('ProbationEmailDelivery', schema);
