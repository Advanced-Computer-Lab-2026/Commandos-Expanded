import dotenv from 'dotenv';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadModels, DEVELOPMENT_PASSWORD } from './seedSupport.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
const tag = 'commandos-payment-qa-v1';
const objectId = (kind, key) => new mongoose.Types.ObjectId(createHash('sha256').update(`${tag}:${kind}:${key}`).digest('hex').slice(0, 24));
const accounts = [
  { key: 'wallet', email: 'payqa.wallet@student.guc.edu.eg', fullName: 'Payment QA Wallet Student', walletBalance: 6000, studentId: '98-99101' },
  { key: 'gateway', email: 'payqa.gateway@student.guc.edu.eg', fullName: 'Payment QA Gateway Student', walletBalance: 0, studentId: '98-99102' },
];
let connected = false;
try {
  if (process.env.NODE_ENV === 'production') throw new Error('Payment QA accounts are disabled in production.');
  const models = await loadModels();
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 }); connected = true;
  if (mongoose.connection.name !== 'test') throw new Error(`Refusing to modify database "${mongoose.connection.name}"; payment QA accounts require the test database.`);
  const term = await models.AcademicTerm.findOne({ isCurrent: true }).lean();
  const coordinator = await models.User.findOne({ role: 'Coordinator', isActive: true }).select('_id').lean();
  const advisor = await models.User.findOne({ role: 'Advisor', isActive: true }).select('_id').lean();
  const courses = await models.Course.find({ isDeleted: { $ne: true }, creditHours: { $gt: 0 } }).sort({ code: 1 }).limit(6).select('_id code name creditHours').lean();
  if (!term || !coordinator || !advisor || courses.length < 6) throw new Error('Need a current term, one active coordinator and advisor, and six active catalogue courses.');
  const ids = Object.fromEntries(accounts.map(account => [account.key, objectId('User', account.key)]));
  const existingEmail = await models.User.find({ email: { $in: accounts.map(account => account.email) } }).select('_id email').lean();
  if (existingEmail.some(user => !Object.values(ids).some(id => String(id) === String(user._id)))) throw new Error('A payment QA email is already used by an unrelated account.');
  const allIds = accounts.flatMap(account => [ids[account.key], objectId('Schedule', account.key), ...['wallet', 'gateway', 'defer'].map(flow => objectId('ExtraHoursRequest', `${account.key}:${flow}`))]);
  const collections = ['users', 'schedules', 'extrahoursrequests', 'financialrecords', 'paymentattempts'];
  for (const name of collections) {
    const count = await mongoose.connection.db.collection(name).countDocuments({ _id: { $in: allIds } });
    if (count) throw new Error(`Payment QA records already exist in ${name}; refusing to overwrite them.`);
  }
  const password = await bcrypt.hash(DEVELOPMENT_PASSWORD, 12), now = new Date();
  const users = accounts.map(account => new models.User({ _id: ids[account.key], fullName: account.fullName, email: account.email,
    password, role: 'Advising Student', studentType: 'Advising Student', isActive: true, faculty: 'MET', major: 'CS', currentSemester: 5,
    academicStanding: 'Good Academic Standing', gpa: 2.5, assignedAdvisor: advisor._id, studentId: account.studentId,
    creditHourAllowance: 18, walletBalance: account.walletBalance, workflowStatus: 'Awaiting Payment Choice', blockingStep: 'Awaiting Payment Choice' }));
  const schedules = accounts.map(account => new models.Schedule({ _id: objectId('Schedule', account.key), student: ids[account.key], term: term._id,
    scheduleType: 'Advising', status: 'Draft', version: 1, studyGroup: '1', selectedCourses: [], assignedSlots: [],
    totalRegisteredHours: 0, allowedCreditHours: 18, extraCreditHours: 0, remainingCreditHours: 18, validationIssues: [] }));
  const requestRecords = [];
  for (const [accountIndex, account] of accounts.entries()) {
    for (const [flowIndex, flow] of ['wallet', 'gateway', 'defer'].entries()) {
      const course = courses[accountIndex * 3 + flowIndex];
      const id = objectId('ExtraHoursRequest', `${account.key}:${flow}`);
      requestRecords.push(new models.ExtraHoursRequest({ _id: id, student: ids[account.key], advisor: advisor._id, term: term._id,
        requestedCourses: [{ course: course._id, courseCode: course.code, courseName: course.name, creditHours: course.creditHours,
          isRepeated: false, pricePerHour: 800, subtotal: course.creditHours * 800 }], totalRequestedHours: course.creditHours,
        totalCost: course.creditHours * 800, coordinatorDecision: 'Approved', coordinatorResponseNote: `Approved payment QA ${flow} scenario.`,
        reviewedBy: coordinator._id, reviewedAt: now, settlementStatus: 'Awaiting Payment Choice', settlementOption: 'None', isHoursActivated: false }));
    }
  }
  for (const document of [...users, ...schedules, ...requestRecords]) await document.validate();
  console.log(JSON.stringify({ database: mongoose.connection.name, mode: process.argv.includes('--apply') ? 'apply' : 'dry-run', password: DEVELOPMENT_PASSWORD,
    accounts: accounts.map(account => ({ email: account.email, password: DEVELOPMENT_PASSWORD, walletBalance: account.walletBalance,
      approvedRequests: ['Wallet payment', 'Gateway failure/cancel/retry', 'Defer to next installment'] })),
    currentTerm: term.name, approvedRequestCount: requestRecords.length }, null, 2));
  if (!process.argv.includes('--apply')) { console.log('Dry run only; pass --apply to create these two accounts and six approved requests.'); process.exitCode = 0; }
  else {
    const modelsToWrite = [
      [models.User.collection, users], [models.Schedule.collection, schedules], [models.ExtraHoursRequest.collection, requestRecords],
    ];
    await mongoose.connection.transaction(async session => {
      for (const [collection, documents] of modelsToWrite) {
        const rows = documents.map(document => ({ ...document.toObject({ depopulate: true }), fixtureTag: tag, createdAt: now, updatedAt: now }));
        await collection.insertMany(rows, { session, ordered: true });
      }
    });
    console.log('Created two payment QA student accounts with six approved, unpaid requests.');
  }
} catch (error) {
  console.error('Payment QA setup failed:', error.name === 'ValidationError' ? Object.entries(error.errors).map(([key, value]) => `${key}: ${value.message}`).join('; ') : error.message);
  process.exitCode = 1;
} finally { if (connected) await mongoose.disconnect(); }
