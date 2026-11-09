import dotenv from 'dotenv';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadModels } from './seedSupport.js';
import { checkDeadline } from '../services/academicTermService.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
mongoose.set('autoCreate', false);
mongoose.set('autoIndex', false);

const tag = 'commandos-swap-qa-v1';
const fixtureId = (model, key) => new mongoose.Types.ObjectId(createHash('sha256').update(`${tag}:${model}:${key}`).digest('hex').slice(0, 24));
const now = new Date();
const password = 'SwapQA-2026!';
const apply = process.argv.includes('--apply');
const cleanup = process.argv.includes('--cleanup');
const mode = cleanup ? 'cleanup' : apply ? 'apply' : 'dry-run';
if (process.env.NODE_ENV === 'production') throw new Error('Swap QA fixtures are disabled in production.');

const logins = [
  ['requester', 'swapqa.requester@student.guc.edu.eg', 'Swap QA Requester'],
  ['responder', 'swapqa.responder@student.guc.edu.eg', 'Swap QA Responder'],
  ['responder-alt', 'swapqa.responder.alt@student.guc.edu.eg', 'Swap QA Alternate Responder'],
  ['withdrawer', 'swapqa.withdrawer@student.guc.edu.eg', 'Swap QA Withdrawer'],
  ['mismatch', 'swapqa.mismatch@student.guc.edu.eg', 'Swap QA Subject Mismatch'],
];
const groupFor = new Map([['requester', '2'], ['responder', '3'], ['responder-alt', '3'], ['withdrawer', '4'], ['mismatch', '3']]);

let models;
try {
  models = await loadModels();
  await mongoose.connect(process.env.MONGO_URI, { autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 15000 });
  if (mongoose.connection.name !== 'test') throw new Error(`Refusing to modify database "${mongoose.connection.name}"; this script only supports the test database.`);
  const term = await models.AcademicTerm.findOne({ isCurrent: true }).lean();
  if (!term) throw new Error('There is no current academic term.');
    if (mode !== 'cleanup') checkDeadline(term, 'swap');

  const ids = {
    course: fixtureId('Course', 'registered'),
    mismatchCourse: fixtureId('Course', 'mismatch'),
    offering: fixtureId('CourseOffering', 'registered'),
    mismatchOffering: fixtureId('CourseOffering', 'mismatch'),
    templates: ['2', '3', '4'].map(group => fixtureId('ScheduleTemplate', group)),
    users: new Map(logins.map(([key]) => [key, fixtureId('User', key)])),
    schedules: new Map(logins.map(([key]) => [key, fixtureId('Schedule', key)])),
  };
  const userIds = [...ids.users.values()];
  const scheduleIds = [...ids.schedules.values()];
  const fixtureCollections = [
    [models.SwapRequest.collection, { $or: [{ requesterStudent: { $in: userIds } }, { responderStudent: { $in: userIds } }] }],
    [models.Schedule.collection, { _id: { $in: scheduleIds } }],
    [models.ScheduleTemplate.collection, { _id: { $in: ids.templates } }],
    [models.CourseOffering.collection, { _id: { $in: [ids.offering, ids.mismatchOffering] } }],
    [models.Course.collection, { _id: { $in: [ids.course, ids.mismatchCourse] } }],
    [models.User.collection, { _id: { $in: userIds } }],
  ];

  if (mode === 'cleanup') {
    for (const [, email] of logins) {
      const byEmail = await models.User.findOne({ email }).select('_id').lean();
      if (byEmail && !userIds.some(id => String(id) === String(byEmail._id))) throw new Error(`Refusing cleanup: ${email} belongs to an unrelated account.`);
    }
    const existing = [];
    for (const [collection, filter] of fixtureCollections) existing.push(...await collection.find(filter).toArray());
    if (existing.some(document => document.fixtureTag !== tag)) throw new Error('Refusing cleanup because a matching record is not marked as a SWAPQA fixture.');
    if (apply) {
      await mongoose.connection.transaction(async session => {
        for (const [collection, filter] of fixtureCollections) await collection.deleteMany(filter, { session });
      });
      console.log('Removed only the deterministic SWAPQA fixture records from the test database.');
    } else console.log(`Cleanup preview: ${existing.length} marked SWAPQA records would be removed. Pass --cleanup --apply to delete them.`);
  } else {
    const emails = logins.map(([, email]) => email);
    const conflicting = await models.User.find({ email: { $in: emails }, _id: { $nin: userIds } }).select('email').lean();
    if (conflicting.length) throw new Error('A SWAPQA login email is already used by an unrelated account; no fixtures were changed.');
    const conflictingCourses = await models.Course.find({ code: { $in: ['SWAPQA-TEST-01', 'SWAPQA-TEST-02'] }, _id: { $nin: [ids.course, ids.mismatchCourse] } }).select('code').lean();
    if (conflictingCourses.length) throw new Error('A SWAPQA course code is already used by an unrelated course; no fixtures were changed.');
    const conflictingTemplates = await models.ScheduleTemplate.find({ term: term._id, major: 'CS', semester: 5, studyGroup: { $in: ['2', '3', '4'] }, _id: { $nin: ids.templates } }).select('studyGroup').lean();
    if (conflictingTemplates.length) throw new Error('A target SWAPQA study group already exists; no fixtures were changed.');
    const mainCourse = new models.Course({ _id: ids.course, code: 'SWAPQA-TEST-01', name: '[TEST] Whole-schedule swap course', creditHours: 6,
      lectureHours: 2, tutorialHours: 2, labHours: 2, totalHours: 6, courseType: 'core', faculty: 'MET', facultyMajor: 'CS', major: 'CS',
      recommendedSemester: 5, offeringSeason: 'Winter', prerequisites: [], prerequisiteCodes: [], fixtureTag: tag });
    const mismatchCourse = new models.Course({ _id: ids.mismatchCourse, code: 'SWAPQA-TEST-02', name: '[TEST] Subject-mismatch course', creditHours: 2,
      lectureHours: 2, tutorialHours: 0, labHours: 0, totalHours: 2, courseType: 'core', faculty: 'MET', facultyMajor: 'CS', major: 'CS',
      recommendedSemester: 5, offeringSeason: 'Winter', prerequisites: [], prerequisiteCodes: [], fixtureTag: tag });
    const groups = ['2', '3', '4'];
    const primarySlots = groups.flatMap((group, groupIndex) => [
      { componentType: 'lecture', major: 'CS', groupNumber: group, day: 'Monday', startTime: '08:30', endTime: '10:30', room: `QA-${group}-L`, maxCapacity: 30, assignedStudentCount: group === '2' || group === '4' ? 1 : 2 },
      { componentType: 'tutorial', major: 'CS', groupNumber: group, tutorialNumber: group, day: 'Tuesday', startTime: '10:30', endTime: '12:30', room: `QA-${group}-T`, maxCapacity: 30, assignedStudentCount: group === '2' || group === '4' ? 1 : 2 },
      { componentType: 'lab', major: 'CS', groupNumber: group, tutorialNumber: group, day: 'Wednesday', startTime: '13:00', endTime: '15:00', room: `QA-${group}-LAB`, maxCapacity: 30, assignedStudentCount: group === '2' || group === '4' ? 1 : 2 },
    ].map(slot => ({ ...slot, _id: fixtureId('OfferingSlot', `${slot.groupNumber}:${slot.componentType}`), remainingCapacity: slot.maxCapacity - slot.assignedStudentCount, instructor: 'Swap QA Fixture' })));
    const mismatchSlot = { _id: fixtureId('OfferingSlot', 'mismatch:lecture'), componentType: 'lecture', major: 'CS', groupNumber: '3', day: 'Thursday', startTime: '08:30', endTime: '10:30', room: 'QA-MISMATCH', maxCapacity: 30, assignedStudentCount: 1, remainingCapacity: 29, instructor: 'Swap QA Fixture' };
    const mainOffering = new models.CourseOffering({ _id: ids.offering, course: ids.course, term: term._id, academicYear: term.academicYear, season: term.season,
      isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 5 }], slots: primarySlots, fixtureTag: tag });
    const otherOffering = new models.CourseOffering({ _id: ids.mismatchOffering, course: ids.mismatchCourse, term: term._id, academicYear: term.academicYear, season: term.season,
      isPublished: true, eligibleMajorGroups: [{ major: 'CS', semester: 5 }], slots: [mismatchSlot], fixtureTag: tag });
    const templates = groups.map((group, index) => new models.ScheduleTemplate({ _id: ids.templates[index], term: term._id, major: 'CS', semester: 5,
      studyGroup: group, courseIds: [ids.course], courseCodes: ['SWAPQA-TEST-01'], isPublished: true,
      slots: primarySlots.filter(slot => slot.groupNumber === group).map(slot => ({ course: ids.course, courseOffering: ids.offering,
        slotId: slot._id, componentType: slot.componentType, major: 'CS', groupNumber: group, tutorialNumber: slot.tutorialNumber,
        day: slot.day, startTime: slot.startTime, endTime: slot.endTime, room: slot.room })), fixtureTag: tag }));
    const hashedPassword = await bcrypt.hash(password, 12);
    const users = logins.map(([key, email, fullName], index) => new models.User({ _id: ids.users.get(key), fullName, email, password: hashedPassword,
      role: 'Normal Student', studentType: 'Normal Student', isActive: true, studentId: `99-${99001 + index}`, faculty: 'MET', major: 'CS',
      currentSemester: 5, academicStanding: 'Good Academic Standing', workflowStatus: 'Schedule Assigned', blockingStep: 'None',
      creditHourAllowance: 34, fixtureTag: tag }));
    const schedules = users.map((user, index) => {
      const key = logins[index][0], group = groupFor.get(key), isMismatch = key === 'mismatch';
      const courseId = isMismatch ? ids.mismatchCourse : ids.course;
      const offeringId = isMismatch ? ids.mismatchOffering : ids.offering;
      const slotData = isMismatch ? [mismatchSlot] : primarySlots.filter(slot => slot.groupNumber === group);
      return new models.Schedule({ _id: ids.schedules.get(key), student: user._id, term: term._id, scheduleType: 'Standard', status: 'Processed', version: 1,
        sourceTemplate: isMismatch ? null : ids.templates[groups.indexOf(group)], studyGroup: group, tutorialNumber: group,
        selectedCourses: [{ course: courseId, courseCode: isMismatch ? 'SWAPQA-TEST-02' : 'SWAPQA-TEST-01',
          courseName: isMismatch ? mismatchCourse.name : mainCourse.name, creditHours: isMismatch ? 2 : 6, isMandatory: false }],
        assignedSlots: slotData.map(slot => ({ course: courseId, courseOffering: offeringId, slotId: slot._id, componentType: slot.componentType,
          major: 'CS', groupNumber: group, tutorialNumber: slot.tutorialNumber, day: slot.day, startTime: slot.startTime, endTime: slot.endTime, room: slot.room })),
        totalRegisteredHours: isMismatch ? 2 : 6, allowedCreditHours: 34, extraCreditHours: 0,
        remainingCreditHours: isMismatch ? 32 : 28, validationIssues: [], processedAt: now, fixtureTag: tag });
    });
    for (const document of [mainCourse, mismatchCourse, mainOffering, otherOffering, ...templates, ...users, ...schedules]) await document.validate();
    console.log(JSON.stringify({ database: mongoose.connection.name, mode, term: term.name, courseCodes: ['SWAPQA-TEST-01', 'SWAPQA-TEST-02'],
      scenarios: ['submit request and reject a duplicate open request', 'anonymous exact-course match for group 3', 'subject-mismatch student in group 3 sees no matching request',
        'complete exchange between groups 2 and 3, with a second completion rejected', 'withdraw requester’s open request', 'review Open, Completed, and Withdrawn statuses'],
      accounts: logins.map(([key, email]) => ({ key, email })), cleanup: 'node scripts/populateSwapTestData.js --cleanup --apply' }, null, 2));
    if (mode === 'apply') {
      const documents = [mainCourse, mismatchCourse, mainOffering, otherOffering, ...templates, ...users, ...schedules];
      const collections = [models.Course.collection, models.CourseOffering.collection, models.ScheduleTemplate.collection, models.User.collection, models.Schedule.collection];
      await mongoose.connection.transaction(async session => {
        for (const collection of collections) {
          const docs = documents.filter(document => document.collection.name === collection.collectionName)
            .map(document => ({ ...document.toObject({ depopulate: true }), fixtureTag: tag, createdAt: now, updatedAt: now }));
          if (!docs.length) continue;
          const idsToWrite = docs.map(document => document._id);
          const existing = await collection.find({ _id: { $in: idsToWrite } }, { session }).toArray();
          if (existing.length) throw new Error('SWAPQA fixtures already exist. Run --cleanup --apply before reseeding; existing test state was left unchanged.');
          const operation = docs.map(document => ({ replaceOne: { filter: { _id: document._id }, replacement: document, upsert: true } }));
          await collection.bulkWrite(operation, { session, ordered: true });
        }
      });
      console.log('SWAPQA records were added without changing existing user, term, schedule, or catalogue records.');
    } else console.log('Dry run only; no database records were changed. Pass --apply to insert the fixtures.');
  }
} catch (error) {
  console.error('SWAPQA population failed:', error.name === 'ValidationError' ? Object.entries(error.errors).map(([key, value]) => `${key}: ${value.message}`).join('; ') : error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
