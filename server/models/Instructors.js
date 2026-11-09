import mongoose from 'mongoose';

const instructorSchema = new mongoose.Schema({
  fullName: { type: String },
  name: { type: String },
  email: { type: String, required: true, unique: true },
  role: { type: String, default: 'Instructor' }
}, { timestamps: true });

export default mongoose.model('Instructor', instructorSchema);
