import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  stateHash: { type: String, required: true, unique: true }, cookieHash: { type: String, required: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  sessionVersion: { type: Number, required: true }, encryptedVerifier: { type: String, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
});
export default mongoose.model('CalendarOAuthState', schema);
