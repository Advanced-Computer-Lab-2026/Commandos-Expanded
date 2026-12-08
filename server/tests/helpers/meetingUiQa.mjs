// Optional browser QA: ephemeral database, fake accounts, no SMTP and no background jobs.
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.EMAIL_RECIPIENT_ALLOWLIST = '';
process.env.CLIENT_URL = 'http://127.0.0.1:5174';
process.env.NODE_ENV = 'test';
const { default: app } = await import('../../server.js');
const { default: User } = await import('../../models/User.js');
const { default: AcademicTerm } = await import('../../models/AcademicTerm.js');
const { MeetingSlot, AdvisingMeeting, AdvisingNote } = await import('../../models/AdvisingMeeting.js');
const { ChatThread, ChatMessage } = await import('../../models/AdvisingChat.js');
const database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
await mongoose.connect(database.getUri());
await Promise.all(Object.values(mongoose.models).map(model => model.init()));
const password = 'Meeting-QA!2026';
const passwordHash = await bcrypt.hash(password, 10);
const makeUser = (fullName, email, role, extra = {}) => User.create({ fullName, email, role, password: passwordHash, ...extra });
const advisor = await makeUser('Alice Advisor', 'meeting.advisor@guc.edu.eg', 'Advisor');
const other = await makeUser('Bob Advisor', 'meeting.other@guc.edu.eg', 'Advisor');
const coordinator = await makeUser('Cora Coordinator', 'meeting.coordinator@guc.edu.eg', 'Coordinator');
const student = await makeUser('Sara Advising', 'meeting.student@student.guc.edu.eg', 'Advising Student', { assignedAdvisor: advisor._id, studentType: 'Advising Student', studentId: '64-10001', major: 'CS', currentSemester: 5, gpa: 2 });
const second = await makeUser('Stan Advising', 'meeting.second@student.guc.edu.eg', 'Advising Student', { assignedAdvisor: advisor._id, studentType: 'Advising Student', studentId: '64-10002', major: 'CS', currentSemester: 5, gpa: 2 });
const now = Date.now(), hour = 3600000, day = 24 * hour;
const term = await AcademicTerm.create({ name: 'Meeting browser QA', isCurrent: true, academicYear: '2026/2027', season: 'Winter', termStartDate: new Date(now - 30 * day), termEndDate: new Date(now + 90 * day),
  teachingStartDate: new Date(now - 20 * day), teachingEndDate: new Date(now + 80 * day), advisingDeadline: new Date(now + 30 * day), normalStudentSwapDeadline: new Date(now + 30 * day) });
await AdvisingNote.create({ student: student._id, author: other._id, authorName: other.fullName, text: 'Previous Advisor note: discuss the graduation plan next time.' });
for (let index = 0; index < 4; index++) await MeetingSlot.create({ advisor: advisor._id, startsAt: new Date(now + (72 + index) * hour), endsAt: new Date(now + (72 + index) * hour + 30 * 60000),
  mode: index % 2 ? 'Online' : 'In Person', room: index % 2 ? '' : 'Advising Office B4', customLink: index % 2 ? 'https://meet.google.com/abc-defg-hij' : '' });
await AdvisingMeeting.create({ student: student._id, advisor: advisor._id, slot: new mongoose.Types.ObjectId(), term: term._id, startsAt: new Date(now - 3 * hour), endsAt: new Date(now - 2 * hour), mode: 'In Person', room: 'B4', topic: 'Draft Review', status: 'Awaiting Attendance' });
for (let index = 0; index < 3; index++) await AdvisingMeeting.create({ student: second._id, advisor: advisor._id, slot: new mongoose.Types.ObjectId(), term: term._id,
  startsAt: new Date(now - (3 + index) * day), endsAt: new Date(now - (3 + index) * day + 30 * 60000), mode: 'In Person', room: 'B4', topic: 'Draft Review', status: 'Did Not Attend' });
const thread = await ChatThread.create({ student: student._id, advisor: advisor._id, assignmentVersion: 0, sequence: 1, lastMessage: 'Could we review my draft?', lastMessageAt: new Date(now - 5 * day) });
await ChatMessage.create({ thread: thread._id, sender: student._id, sequence: 1, clientId: 'meeting-qa-message-1', text: 'Could we review my draft?', createdAt: new Date(now - 5 * day) });
const apiServer = app.listen(5055, '127.0.0.1');
await new Promise(resolve => apiServer.once('listening', resolve));
const { createServer } = await import('../../../client/node_modules/vite/dist/node/index.js');
const clientRoot = fileURLToPath(new URL('../../../client/', import.meta.url));
const vite = await createServer({ root: clientRoot, server: { host: '127.0.0.1', port: 5174, strictPort: true, proxy: { '/api': 'http://127.0.0.1:5055' } } });
await vite.listen();
console.log(JSON.stringify({ url: 'http://127.0.0.1:5174', password, accounts: [advisor.email, coordinator.email, student.email], studentId: String(student._id), isolated: true }));
async function close() { await vite.close(); await new Promise(resolve => apiServer.close(resolve)); await mongoose.disconnect(); await database.stop(); process.exit(0); }
process.on('SIGINT', close); process.on('SIGTERM', close);
