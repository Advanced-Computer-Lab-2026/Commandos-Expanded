import mongoose from 'mongoose';

const { Schema } = mongoose;
const ref = model => ({ type: Schema.Types.ObjectId, ref: model, required: true });
export const MEETING_MODES = ['In Person', 'Online'];
export const MEETING_TOPICS = ['Draft Review', 'Extra Hours', 'Graduation Plan', 'Academic Progress', 'Other'];
export const MEETING_STATUSES = ['Booked', 'Awaiting Attendance', 'Attended', 'Did Not Attend', 'Cancelled'];

const slotSchema = new Schema({
  advisor: ref('User'), startsAt: { type: Date, required: true }, endsAt: { type: Date, required: true },
  mode: { type: String, enum: MEETING_MODES, required: true }, room: String, customLink: String,
  published: { type: Boolean, default: true }, bookedMeeting: { type: Schema.Types.ObjectId, ref: 'AdvisingMeeting', default: null },
}, { timestamps: true });
slotSchema.index({ advisor: 1, published: 1, startsAt: 1 });

const meetingSchema = new Schema({
  student: ref('User'), advisor: ref('User'), slot: ref('AdvisingMeetingSlot'), term: { type: Schema.Types.ObjectId, ref: 'AcademicTerm' },
  startsAt: { type: Date, required: true }, endsAt: { type: Date, required: true },
  mode: { type: String, enum: MEETING_MODES, required: true }, room: String, customLink: String,
  topic: { type: String, enum: MEETING_TOPICS, required: true }, description: { type: String, maxlength: 2000, default: '' },
  status: { type: String, enum: MEETING_STATUSES, default: 'Booked' }, version: { type: Number, default: 1 },
  reminderVersion: { type: Number, default: 1 },
  cancelledReason: String, attendanceAt: Date,
  history: [{ _id: false, action: String, at: Date, actor: { type: Schema.Types.ObjectId, ref: 'User' }, startsAt: Date, endsAt: Date }],
}, { timestamps: true });
// Past reservations are moved to Awaiting Attendance when the student next books.
meetingSchema.index({ student: 1 }, { unique: true, partialFilterExpression: { status: 'Booked' } });
meetingSchema.index({ slot: 1 }, { unique: true, partialFilterExpression: { status: { $in: ['Booked', 'Awaiting Attendance', 'Attended', 'Did Not Attend'] } } });
meetingSchema.index({ advisor: 1, startsAt: 1 });
meetingSchema.index({ student: 1, startsAt: -1 });

const noteSchema = new Schema({
  student: ref('User'), author: ref('User'), authorName: { type: String, required: true },
  meeting: { type: Schema.Types.ObjectId, ref: 'AdvisingMeeting', default: null },
  text: { type: String, required: true, maxlength: 5000 }, version: { type: Number, default: 1 },
}, { timestamps: true });
noteSchema.index({ student: 1, createdAt: -1 });

const reminderSchema = new Schema({
  meeting: ref('AdvisingMeeting'), version: Number, hoursBefore: Number, recipient: ref('User'),
  status: { type: String, enum: ['Pending', 'Sent', 'Suppressed'], default: 'Pending' },
  inAppSent: { type: Boolean, default: false }, attempts: { type: Number, default: 0 },
  leaseToken: String, leaseUntil: Date, nextAttemptAt: { type: Date, default: Date.now },
}, { timestamps: true });
reminderSchema.index({ meeting: 1, version: 1, hoursBefore: 1, recipient: 1 }, { unique: true });

export const MeetingSlot = mongoose.model('AdvisingMeetingSlot', slotSchema);
export const AdvisingMeeting = mongoose.model('AdvisingMeeting', meetingSchema);
export const AdvisingNote = mongoose.model('AdvisingNote', noteSchema);
export const MeetingReminder = mongoose.model('MeetingReminder', reminderSchema);
