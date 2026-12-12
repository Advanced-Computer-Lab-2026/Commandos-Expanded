import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  termKey: { type: String, required: true },
  edits: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
  previousEdits: { type: mongoose.Schema.Types.Mixed, default: null },
  version: { type: Number, required: true, default: 1 },
}, { timestamps: true, minimize: false });

schema.index({ student: 1, termKey: 1 }, { unique: true });
export default mongoose.model('AcademicFutureScenario', schema);
