import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';

const chargeSchema = new mongoose.Schema({
  request: { type: mongoose.Schema.Types.ObjectId, ref: 'ExtraHoursRequest', required: true },
  financialRecord: { type: mongoose.Schema.Types.ObjectId, ref: 'FinancialRecord', required: true },
  amountCents: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  status: { type: String, enum: ['Outstanding', 'Cancelled'], default: 'Outstanding' },
}, { _id: false });

const installmentSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  sourceTerm: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
  term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', default: null },
  reference: { type: String, required: true, default: () => `INST-${randomUUID()}`, unique: true },
  label: { type: String, required: true },
  status: { type: String, enum: ['Scheduled', 'Closed'], default: 'Scheduled' },
  outstandingCents: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
  charges: [chargeSchema],
}, { timestamps: true });

installmentSchema.index({ student: 1, sourceTerm: 1 }, { unique: true });
installmentSchema.index({ student: 1, status: 1 });
export default mongoose.model('UniversityInstallment', installmentSchema);
