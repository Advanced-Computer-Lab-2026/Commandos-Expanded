import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
  request: { type: mongoose.Schema.Types.ObjectId, ref: 'ExtraHoursRequest', required: true },
  financialRecord: { type: mongoose.Schema.Types.ObjectId, ref: 'FinancialRecord', required: true },
  reason: { type: String, required: true, maxlength: 500 },
  status: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Pending' },
  responseNote: String, reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, reviewedAt: Date,
}, { timestamps: true });
schema.index({ financialRecord: 1 }, { unique: true, partialFilterExpression: { status: 'Pending' } });
schema.index({ student: 1, term: 1, status: 1 });
export default mongoose.model('FinancialReversalRequest', schema);
