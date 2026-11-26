import dotenv from 'dotenv';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadModels, DEVELOPMENT_PASSWORD } from './seedSupport.js';
import { slotAllowsMajor } from '../utils/slotMajor.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });

const fixtureTag = 'stripe-evaluation-accounts-v1';
const objectId = (kind, key) => new mongoose.Types.ObjectId(
  createHash('sha256').update(`${fixtureTag}:${kind}:${key}`).digest('hex').slice(0, 24),
);
const accounts = process.argv.includes('--single') ? [
  { key: 'nourhan-samir-card', email: 'nourhan.samir@student.guc.edu.eg', fullName: 'Nourhan Samir', studentId: '98-99215', walletBalance: 0, scenario: 'Fresh approved unpaid request for Stripe Checkout testing.' },
] : [
  { key: 'successful-card', email: 'laila.fawzy@student.guc.edu.eg', fullName: 'Laila Fawzy', studentId: '98-99211', walletBalance: 0, scenario: 'Use Stripe test card 4242 4242 4242 4242; Stripe confirmation marks this request Paid.' },
  { key: 'declined-card', email: 'karim.nabil@student.guc.edu.eg', fullName: 'Karim Nabil', studentId: '98-99212', walletBalance: 0, scenario: 'Use Stripe test card 4000 0000 0000 0002 to demonstrate a declined card.' },
  { key: 'awaiting-card', email: 'dina.hossam@student.guc.edu.eg', fullName: 'Dina Hossam', studentId: '98-99213', walletBalance: 0, scenario: 'Leave this approved request unpaid to demonstrate awaiting card payment.' },
  { key: 'wallet', email: 'tarek.mahfouz@student.guc.edu.eg', fullName: 'Tarek Mahfouz', studentId: '98-99214', walletBalance: 6000, scenario: 'Pay from the student wallet; the balance covers the approved charge.' },
];
const selectedComponents = course => ['lecture', 'tutorial', 'lab'].filter(component => Number(course[`${component}Hours`]) > 0);
let connected = false;

try {
  if (process.env.NODE_ENV === 'production') throw new Error('Stripe evaluation accounts are disabled in production.');
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not configured in server/.env.');
  const models = await loadModels();
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
  connected = true;
  if (mongoose.connection.name !== 'test') throw new Error(`Refusing database "${mongoose.connection.name}"; evaluation accounts can only be seeded into the test database.`);

  const term = await models.AcademicTerm.findOne({ isCurrent: true }).lean();
  const advisor = await models.User.findOne({ role: 'Advisor', isActive: true, isAdvisingActive: true }).select('_id').lean();
  const coordinator = await models.User.findOne({ role: 'Coordinator', isActive: true }).select('_id').lean();
  if (!term || !advisor || !coordinator) throw new Error('A current term, active Advisor, and active Coordinator are required.');
  if (new Date() >= new Date(term.advisingDeadline)) throw new Error('The current advising deadline has passed. Reopen it before preparing a payable advising request.');

  const offerings = await models.CourseOffering.find({ term: term._id, isPublished: true })
    .populate('course', 'code name creditHours lectureHours tutorialHours labHours isDeleted')
    .sort({ _id: 1 }).lean();
  const usableCourses = offerings.filter(offering => {
    const course = offering.course;
    if (!course || course.isDeleted || !(Number(course.creditHours) > 0)) return false;
    const components = selectedComponents(course);
    return components.length > 0 && components.every(component => offering.slots.some(slot =>
      slot.componentType === component && Number.isInteger(slot.maxCapacity) && slot.maxCapacity > 0
      && Number.isInteger(slot.assignedStudentCount) && slot.assignedStudentCount >= 0
      && Number(slot.remainingCapacity) > 0 && slotAllowsMajor(slot, 'CS', offering.eligibleMajorGroups)));
  });
  if (usableCourses.length < accounts.length) throw new Error(`Need ${accounts.length} published current-term CS course offerings with available lecture/tutorial/lab slots.`);
  const chosen = usableCourses.slice(0, accounts.length);

  const ids = Object.fromEntries(accounts.map(account => [account.key, objectId('User', account.key)]));
  const existingUsers = await models.User.find({ $or: [
    { email: { $in: accounts.map(account => account.email) } },
    { studentId: { $in: accounts.map(account => account.studentId) } },
  ] }).select('_id email studentId').lean();
  if (existingUsers.length) throw new Error(`An evaluation email or student ID is already in use (${existingUsers.map(user => user.email).join(', ')}); no records were changed.`);

  const schedules = accounts.map(account => objectId('Schedule', account.key));
  const requests = accounts.map(account => objectId('ExtraHoursRequest', account.key));
  const allIds = [...Object.values(ids), ...schedules, ...requests];
  for (const collection of ['users', 'schedules', 'extrahoursrequests', 'financialrecords', 'paymentattempts']) {
    if (await mongoose.connection.db.collection(collection).countDocuments({ _id: { $in: allIds } })) {
      throw new Error(`Evaluation fixture IDs already exist in ${collection}; no records were changed.`);
    }
  }

  const password = await bcrypt.hash(DEVELOPMENT_PASSWORD, 12);
  const now = new Date();
  const students = accounts.map(account => new models.User({
    _id: ids[account.key], fullName: account.fullName, email: account.email, password,
    role: 'Advising Student', studentType: 'Advising Student', isActive: true,
    faculty: 'MET', major: 'CS', currentSemester: 5, studentId: account.studentId,
    academicStanding: 'Good Academic Standing', gpa: 2.5, assignedAdvisor: advisor._id,
    studyGroup: '1', creditHourAllowance: 18, walletBalance: account.walletBalance,
    workflowStatus: 'Awaiting Payment Choice', blockingStep: 'Awaiting Payment Choice',
  }));
  const advisingSchedules = accounts.map((account, index) => new models.Schedule({
    _id: schedules[index], student: ids[account.key], term: term._id,
    scheduleType: 'Advising', status: 'Draft', version: 1, studyGroup: '1',
    selectedCourses: [], assignedSlots: [], totalRegisteredHours: 0,
    allowedCreditHours: 18, extraCreditHours: 0, remainingCreditHours: 18, validationIssues: [],
  }));
  const approvedRequests = accounts.map((account, index) => {
    const { course } = chosen[index];
    const hours = Number(course.creditHours);
    const pricePerHour = 800;
    return new models.ExtraHoursRequest({
      _id: requests[index], student: ids[account.key], advisor: advisor._id, term: term._id,
      requestedCourses: [{ course: course._id, courseCode: course.code, courseName: course.name,
        creditHours: hours, extraCreditHours: hours, isRepeated: false,
        pricePerHour, subtotal: hours * pricePerHour }],
      totalRequestedHours: hours, totalCost: hours * pricePerHour,
      coordinatorDecision: 'Approved', coordinatorResponseNote: `Approved Stripe evaluation case: ${account.key}.`,
      reviewedBy: coordinator._id, reviewedAt: now,
      settlementStatus: 'Awaiting Payment Choice', settlementOption: 'None', paymentChoice: 'Pay Now',
      isHoursActivated: false,
    });
  });
  for (const document of [...students, ...advisingSchedules, ...approvedRequests]) await document.validate();

  const plan = accounts.map((account, index) => ({
    name: account.fullName, email: account.email, studentId: account.studentId,
    password: DEVELOPMENT_PASSWORD, walletBalance: account.walletBalance,
    scenario: account.scenario, approvedCourse: chosen[index].course.code,
    amountEGP: approvedRequests[index].totalCost, initialStatus: 'Awaiting Payment Choice',
  }));
  const mohamed = await models.User.findOne({ email: 'mohamed.ahmed@student.guc.edu.eg', role: 'Advising Student' }).select('_id').lean();
  const mohamedRequest = mohamed && await models.ExtraHoursRequest.findOne({ student: mohamed._id, coordinatorDecision: 'Approved', settlementStatus: 'Awaiting Payment Choice', isHoursActivated: false }).select('requestedCourses totalCost paymentChoice').lean();
  console.log(JSON.stringify({ database: mongoose.connection.name, term: term.name,
    mode: process.argv.includes('--apply') ? 'apply' : 'dry-run', accounts: plan,
    existingMohamedSuccessCase: mohamedRequest ? { email: 'mohamed.ahmed@student.guc.edu.eg', course: mohamedRequest.requestedCourses?.[0]?.courseCode, amountEGP: mohamedRequest.totalCost, status: 'Awaiting Payment Choice', paymentChoice: mohamedRequest.paymentChoice } : null,
  }, null, 2));

  if (!process.argv.includes('--apply')) {
    console.log(`Dry run only. Pass --apply to create ${accounts.length} account(s), advising schedules, and approved unpaid requests.`);
  } else {
    const rows = [
      [models.User.collection, students],
      [models.Schedule.collection, advisingSchedules],
      [models.ExtraHoursRequest.collection, approvedRequests],
    ];
    await mongoose.connection.transaction(async session => {
      for (const [collection, documents] of rows) {
        await collection.insertMany(documents.map(document => ({
          ...document.toObject({ depopulate: true }), fixtureTag, createdAt: now, updatedAt: now,
        })), { session, ordered: true });
      }
    });
    console.log(`Created ${accounts.length} advising evaluation account(s). All payment requests remain unpaid until wallet settlement or Stripe confirms the card payment.`);
  }
} catch (error) {
  console.error('Stripe evaluation account setup failed:', error.name === 'ValidationError'
    ? Object.entries(error.errors).map(([key, value]) => `${key}: ${value.message}`).join('; ')
    : error.message);
  process.exitCode = 1;
} finally {
  if (connected) await mongoose.disconnect();
}
