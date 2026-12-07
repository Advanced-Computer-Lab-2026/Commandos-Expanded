import mongoose from 'mongoose';

const { Schema } = mongoose;
const userRef = { type: Schema.Types.ObjectId, ref: 'User', required: true };

const threadSchema = new Schema({
  student: userRef,
  advisor: userRef,
  assignmentVersion: { type: Number, required: true },
  sequence: { type: Number, default: 0 },
  studentRead: { type: Number, default: 0 },
  advisorRead: { type: Number, default: 0 },
  studentUnread: { type: Number, default: 0 },
  advisorUnread: { type: Number, default: 0 },
  lastMessage: String,
  lastMessageAt: Date,
}, { timestamps: true });

threadSchema.index({ student: 1, advisor: 1, assignmentVersion: 1 }, { unique: true });
threadSchema.index({ advisor: 1, lastMessageAt: -1 });

const messageSchema = new Schema({
  thread: { type: Schema.Types.ObjectId, ref: 'AdvisingChat', required: true },
  sender: userRef,
  clientId: { type: String, required: true },
  sequence: { type: Number, required: true },
  text: { type: String, required: true, maxlength: 2000 },
}, { timestamps: true });

messageSchema.index({ thread: 1, sequence: 1 }, { unique: true });
messageSchema.index({ thread: 1, sender: 1, clientId: 1 }, { unique: true });

const typingSchema = new Schema({
  thread: { type: Schema.Types.ObjectId, required: true },
  sender: userRef,
  expiresAt: { type: Date, required: true },
});
typingSchema.index({ thread: 1, sender: 1 }, { unique: true });
typingSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const ChatThread = mongoose.model('AdvisingChat', threadSchema);
export const ChatMessage = mongoose.model('AdvisingChatMessage', messageSchema);
export const ChatTyping = mongoose.model('AdvisingChatTyping', typingSchema);
