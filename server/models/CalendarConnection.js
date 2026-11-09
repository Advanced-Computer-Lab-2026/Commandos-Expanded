import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  encryptedTokens: { type: String, required: true, select: false },
  revision: { type: String, required: true },
  calendarId: String,
  managedEvents: [{ _id: false, eventId: String, hash: String }],
  lastFingerprint: String,
  lastSyncedAt: Date,
  nextAttemptAt: { type: Date, default: Date.now },
  attempts: { type: Number, default: 0 },
  status: { type: String, enum: ['Pending', 'Synced', 'Retrying', 'Reconnect Required'], default: 'Pending' },
  lastError: String,
  leaseToken: String,
  leaseUntil: Date,
}, { timestamps: true });
export default mongoose.model('CalendarConnection', schema);
