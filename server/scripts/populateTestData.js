import dotenv from 'dotenv';
import mongoose from 'mongoose';
import dns from 'node:dns';
import { createHash, randomInt } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadModels } from './seedSupport.js';
import { readCurriculum } from './curriculumData.js';
import { validateTerm, checkDeadline } from '../services/academicTermService.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
mongoose.set('autoCreate', false);
mongoose.set('autoIndex', false);
const apply = process.argv.includes('--apply');
const backupPath = process.argv.find(arg => arg.startsWith('--backup='))?.slice(9);
const now = new Date();
const id = (model, key) => new mongoose.Types.ObjectId(createHash('sha256').update(`curriculum-test-data-v1:${model}:${key}`).digest('hex').slice(0, 24));
const sameId = (a, b) => String(a) === String(b);
const pick = values => values[randomInt(values.length)];
const hashUsers = users => createHash('sha256').update(mongoose.mongo.BSON.serialize({ users })).digest('hex');

// This script deliberately has no write path for User. --apply is required for writes.
try {
  if (process.env.NODE_ENV === 'production') throw new Error('Test population is disabled in production.');
  dns.setServers(['8.8.8.8', '8.8.4.4']);
  const models = await loadModels();
  await mongoose.connect(process.env.MONGO_URI, { autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 10000 });
  if (mongoose.connection.name !== 'test') throw new Error('This population script only targets the test database.');
  const usersBefore = await models.User.collection.find().sort({ _id: 1 }).toArray();
  const usersHash = hashUsers(usersBefore);
  const students = usersBefore.filter(u => ['Normal Student', 'Advising Student'].includes(u.role));
  const advisors = usersBefore.filter(u => u.role === 'Advisor');
  const coordinator = usersBefore.find(u => u.role === 'Coordinator');
  if (!students.length || !advisors.length || !coordinator) throw new Error('Existing students, advisors and coordinator are required.');
  const { courses: curriculum, placeholders } = await readCurriculum();
  const existingCourses = await models.Course.find().lean();
  const approvedCodes = new Set(curriculum.map(c => c.code));
  const removedCourses = existingCourses.filter(c => !approvedCodes.has(c.code));
  const removedIds = new Set(removedCourses.map(c => String(c._id)));
  // Never delete a course that would require changing a protected User document.
  function referencesRemovedCourse(value) {
    if (value instanceof mongoose.Types.ObjectId) return removedIds.has(String(value));
    if (Array.isArray(value)) return value.some(referencesRemovedCourse);
    if (value && typeof value === 'object') return Object.values(value).some(referencesRemovedCourse);
    return false;
  }
  if (usersBefore.some(referencesRemovedCourse)) throw new Error('A non-curriculum course is referenced by Users; refusing to change Users or break their history.');
  const fixtures = Object.fromEntries(Object.keys(models).filter(name => name !== 'User').map(name => [name, []]));
  const add = (model, key, fields) => {
    if (model === 'User') throw new Error('Users are protected.');
    const document = new models[model]({ _id: id(model, key), ...fields, createdAt: now, updatedAt: now });
    fixtures[model].push(document);
    return document;
  };
  const courseByCode = new Map();
  for (const source of curriculum) {
    const existing = existingCourses.find(c => c.code === source.code);
    const { sourceRows, cohortSemesters, cohorts, ...fields } = source;
    const course = add('Course', source.code, { ...fields, ...(existing ? { _id: existing._id, createdAt: existing.createdAt } : {}) });
    courseByCode.set(source.code, course);
  }
  for (const course of courseByCode.values()) course.prerequisites = course.prerequisiteCodes.map(code => courseByCode.get(code)._id);
  const year = now.getUTCMonth() >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const academicYear = `${year}/${year + 1}`;
  const terms = [
    { season: 'Winter', start: `${year}-09-01`, end: `${year + 1}-01-31`, teachingEnd: `${year + 1}-01-15` },
    { season: 'Spring', start: `${year + 1}-02-01`, end: `${year + 1}-06-30`, teachingEnd: `${year + 1}-06-15` },
    { season: 'Summer', start: `${year + 1}-07-01`, end: `${year + 1}-08-31`, teachingEnd: `${year + 1}-08-20` },
  ].map((t, index) => {
    const start = new Date(t.start), end = new Date(t.end);
    const deadline = new Date(Math.min(end.getTime(), Math.max(start.getTime() + 30 * 86400000, now.getTime() + 45 * 86400000)));
    return add('AcademicTerm', `${academicYear}:${t.season}`, {
      ...validateTerm({ name: `${t.season} ${index ? year + 1 : year}`, academicYear, season: t.season,
        termStartDate: start, termEndDate: end, teachingStartDate: start, teachingEndDate: new Date(t.teachingEnd),
        advisingDeadline: deadline, normalStudentSwapDeadline: deadline }),
      isCurrent: now >= start && now <= end,
    });
  });
  const currentTerm = terms.find(t => t.isCurrent);
  if (!currentTerm) throw new Error('No current test term for today.');
  checkDeadline(currentTerm, 'advising');
  checkDeadline(currentTerm, 'swap');
  const rawInstructors = await mongoose.connection.db.collection('instructors').find({}, { projection: { fullName: 1 } }).toArray();
  const instructorNames = rawInstructors.length ? rawInstructors.map(i => i.fullName) : ['Dr. Ahmed Hassan', 'Dr. Salma Tarek'];
  const offeringMap = new Map();
  const dayNames = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
  const timeRanges = [['08:30', '10:00'], ['10:00', '11:30'], ['11:45', '13:15'], ['13:45', '15:15'], ['15:30', '17:00'], ['17:15', '18:45']];
  function offeringFor(course, term) {
    const key = `${term.season}:${course.code}`;
    if (!offeringMap.has(key)) {
      const source = curriculum.find(c => c.code === course.code);
      offeringMap.set(key, add('CourseOffering', `${academicYear}:${key}`, {
        course: course._id, term: term._id, academicYear, season: term.season,
        assignedInstructors: instructorNames, isPublished: true,
        eligibleMajorGroups: source.cohorts, slots: [],
      }));
    }
    return offeringMap.get(key);
  }
  function courseSlots(course, offering, group, offset = 0) {
    const slots = [];
    for (const [componentType, hours] of [['lecture', course.lectureHours], ['tutorial', course.tutorialHours], ['lab', course.labHours]]) {
      for (let repeat = 0; repeat < Math.ceil(hours / 2); repeat++) {
        const position = offset + slots.length;
        if (position >= 36) throw new Error('Template exceeds available weekly slots.');
        const [startTime, endTime] = timeRanges[position % 6];
        const slot = {
          _id: id('Slot', `${offering._id}:${group}:${componentType}:${repeat}`), componentType, groupNumber: group,
          day: dayNames[Math.floor(position / 6)], startTime, endTime,
          room: `${componentType === 'lab' ? 'Lab' : 'C'}${randomInt(1, 8)}.${randomInt(100, 310)}`,
          maxCapacity: 40, assignedStudentCount: 0, remainingCapacity: 40, instructor: pick(instructorNames),
        };
        offering.slots.push(slot);
        slots.push({ course: course._id, courseOffering: offering._id, slotId: slot._id, componentType, groupNumber: group, day: slot.day, startTime, endTime, room: slot.room });
      }
    }
    return slots;
  }
  const templates = [];
  for (const term of terms.filter(t => t.season !== 'Summer')) {
    for (const major of ['CS', 'DMET']) for (const semester of [1, 2, 3, 4, 5, 6, 7, 9, 10]) {
      const candidates = curriculum.filter(c => c.cohorts.some(cohort => cohort.semester === semester && [major, 'Both'].includes(cohort.major)) && [term.season, 'Both', 'All'].includes(c.offeringSeason));
      if (!candidates.length) continue;
      const selected = [], cap = 34;
      let hours = 0;
      for (const c of candidates) if (hours + c.creditHours <= cap) { selected.push(courseByCode.get(c.code)); hours += c.creditHours; }
      for (let group = 1; group <= 2; group++) {
        const studyGroup = `${major}${semester}-G${group}`;
        const template = add('ScheduleTemplate', `${academicYear}:${term.season}:${studyGroup}`, { term: term._id, major, semester, studyGroup, courseIds: selected.map(c => c._id), courseCodes: selected.map(c => c.code), isPublished: true, slots: [] });
        for (const course of selected) template.slots.push(...courseSlots(course, offeringFor(course, term), studyGroup, template.slots.length));
        templates.push(template);
      }
    }
  }
  // Every actual curriculum course receives an offering, including a course omitted by a template's hour cap.
  for (const source of curriculum) {
    const term = terms.find(t => t.season === (source.offeringSeason === 'Spring' ? 'Spring' : 'Winter'));
    const offering = offeringFor(courseByCode.get(source.code), term);
    if (!offering.slots.length) courseSlots(courseByCode.get(source.code), offering, 'G1');
  }
  const schedules = new Map();
  for (const [index, student] of students.entries()) {
    const template = templates.find(t => sameId(t.term, currentTerm._id) && t.major === student.major && t.semester === student.currentSemester && t.studyGroup.endsWith(`G${index % 2 + 1}`));
    // Spring cohorts can still test registration against their matching upcoming term.
    const matching = template || templates.find(t => t.major === student.major && t.semester === student.currentSemester && t.studyGroup.endsWith(`G${index % 2 + 1}`));
    if (!matching) continue;
    const term = terms.find(t => sameId(t._id, matching.term));
    const cap = student.creditHourAllowance || (student.role === 'Normal Student' ? 34 : 18);
    const selectedCourses = []; let total = 0;
    for (const code of matching.courseCodes) {
      const course = courseByCode.get(code);
      if (total + course.creditHours > cap) continue;
      total += course.creditHours;
      selectedCourses.push({ course: course._id, courseCode: course.code, courseName: course.name, creditHours: course.creditHours, isMandatory: course.courseType === 'core' });
    }
    const selectedIds = new Set(selectedCourses.map(c => String(c.course)));
    const processed = student.role === 'Normal Student' || student.workflowStatus === 'Processed';
    const schedule = add('Schedule', `${student._id}:${term._id}`, {
      student: student._id, term: term._id, scheduleType: student.role === 'Normal Student' ? 'Standard' : 'Advising',
      sourceTemplate: matching._id, studyGroup: matching.studyGroup,
      status: processed ? 'Processed' : student.workflowStatus === 'Ready for Student Review' ? student.workflowStatus : 'Draft',
      selectedCourses, assignedSlots: matching.slots.filter(s => selectedIds.has(String(s.course))),
      totalRegisteredHours: total, allowedCreditHours: cap, remainingCreditHours: cap - total,
      processedAt: processed ? now : null, processedBy: processed ? coordinator._id : null,
    });
    schedules.set(String(student._id), schedule);
    const staff = advisors.find(a => sameId(a._id, student.assignedAdvisor)) || coordinator;
    add('ActivityLog', `schedule:${student._id}`, { student: student._id, studentId: student.studentId, action: processed ? 'Schedule Processed' : 'Schedule Created', scheduleVersion: 1, staffMember: staff._id, staffFullName: staff.fullName, staffEmail: staff.email, staffRole: staff.role, metadata: { testData: true, schedule: schedule._id }, actionDate: now });
    add('Notification', `schedule:${student._id}`, { recipient: student._id, title: 'Test schedule available', message: 'A sample schedule is available for testing university scheduling features.', type: processed ? 'ScheduleProcessed' : 'ScheduleReview', link: '/student/schedule', isRead: index % 3 === 0 });
    if (student.role === 'Advising Student') add('StudentPreference', `${student._id}:${term._id}`, { student: student._id, term: term._id, preferredDays: [pick(dayNames)], desiredDaysOff: ['Friday'], preferredTimeRanges: [{ startTime: '08:30', endTime: '13:15' }], preferredGroups: [matching.studyGroup], priorityRank: randomInt(1, 4), optionalNote: 'Sample preference for feature testing.' });
    for (const selectedSlot of schedule.assignedSlots) {
      const offering = [...offeringMap.values()].find(o => sameId(o._id, selectedSlot.courseOffering));
      const slot = offering.slots.find(s => sameId(s._id, selectedSlot.slotId));
      slot.assignedStudentCount++; slot.remainingCapacity = slot.maxCapacity - slot.assignedStudentCount;
    }
  }
  const advising = students.filter(s => s.role === 'Advising Student' && schedules.has(String(s._id)) && advisors.some(a => sameId(a._id, s.assignedAdvisor)));
  if (advising.length < 3) throw new Error('At least three assigned advising students are needed for request scenarios.');
  for (const [index, student] of advising.entries()) {
    const advisor = advisors.find(a => sameId(a._id, student.assignedAdvisor));
    const schedule = schedules.get(String(student._id));
    const term = terms.find(t => sameId(t._id, schedule.term));
    const selected = schedule.selectedCourses[index % schedule.selectedCourses.length];
    const status = ['Pending', 'Approved', 'Rejected'][index % 3];
    const reviewed = status === 'Pending' ? {} : { reviewedBy: coordinator._id, reviewedAt: now, coordinatorResponseNote: 'Sample coordinator decision for testing.' };
    const requestedCourse = [...courseByCode.values()].find(c => [student.major, 'Both'].includes(c.major) && !schedule.selectedCourses.some(s => sameId(s.course, c._id)) && [term.season, 'Both', 'All'].includes(c.offeringSeason));
    const totalCost = requestedCourse.creditHours * 800;
    const extra = add('ExtraHoursRequest', `extra:${student._id}`, { student: student._id, advisor: advisor._id, term: term._id,
      requestedCourses: [{ course: requestedCourse._id, courseCode: requestedCourse.code, courseName: requestedCourse.name, creditHours: requestedCourse.creditHours, isRepeated: false, pricePerHour: 800, subtotal: totalCost }],
      totalRequestedHours: requestedCourse.creditHours, totalCost, coordinatorDecision: status,
      // Approved requests remain awaiting payment, so no User or schedule allowance needs changing.
      settlementStatus: status === 'Approved' ? 'Awaiting Payment Choice' : status === 'Rejected' ? 'Cancelled' : 'Awaiting Coordinator Approval', ...reviewed,
    });
    if (status === 'Approved') {
      // A cancelled charge is a complete financial scenario without altering a student's wallet.
      const cancelled = add('ExtraHoursRequest', `cancelled:${student._id}`, { student: student._id, advisor: advisor._id, term: term._id, requestedCourses: extra.requestedCourses.toObject(), totalRequestedHours: extra.totalRequestedHours, totalCost,
        coordinatorDecision: 'Approved', reviewedBy: coordinator._id, reviewedAt: now, settlementStatus: 'Cancelled', settlementOption: 'Deferred Installment', isHoursActivated: false });
      add('FinancialRecord', `cancelled:${student._id}`, { student: student._id, request: cancelled._id, amount: totalCost, recordType: 'Charge Cancellation', settlementOption: 'Deferred Installment', status: 'Cancelled', deferredChargeReference: `TEST-DEF-${String(cancelled._id).slice(-8)}`, linkedInstallmentTerm: academicYear, reversalReason: 'Test request cancelled before hours activation.', reversedBy: coordinator._id, reversedAt: now });
    }
    add('MandatoryRemovalRequest', `removal:${student._id}`, { student: student._id, advisor: advisor._id, course: selected.course, term: term._id, reasonCategory: 'Other', reasonDetails: 'Sample course removal request for testing.', status: 'Pending' });
    add('ExitExamRequest', `exit:${student._id}`, { student: student._id, advisor: advisor._id, course: selected.course, reasonWhyCannotBeRepeated: 'Test scenario: the course cannot be repeated before the planned graduation.', status, ...reviewed });
    const currentSlot = schedule.assignedSlots.find(s => sameId(s.course, selected.course));
    if (currentSlot) add('SlotChangeRequest', `slot:${student._id}`, { student: student._id, advisor: advisor._id, term: term._id, schedule: schedule._id, course: selected.course, componentType: currentSlot.componentType,
      currentSlot: { ...currentSlot.toObject() }, preferenceNote: 'Please consider an earlier group for this test request.', status: 'Pending' });
    const planCourses = [...courseByCode.values()].filter(c => [student.major, 'Both'].includes(c.major) && c.offeringSeason === 'Spring').slice(randomInt(0, 3), 4);
    const planStatus = ['Private Draft', 'Submitted', 'Accepted', 'Rejected'][index % 4];
    add('GraduationPlan', `plan:${student._id}`, { student: student._id, advisor: advisor._id, status: planStatus,
      termsPlan: [{ termSeason: 'Spring', academicYear, courses: planCourses.map(c => ({ course: c._id, courseCode: c.code, creditHours: c.creditHours })), totalCreditHours: planCourses.reduce((sum, c) => sum + c.creditHours, 0) }],
      submittedAt: planStatus === 'Private Draft' ? null : now, reviewedBy: ['Accepted', 'Rejected'].includes(planStatus) ? coordinator._id : null, reviewedAt: ['Accepted', 'Rejected'].includes(planStatus) ? now : null,
      coordinatorNote: ['Accepted', 'Rejected'].includes(planStatus) ? 'Sample graduation-plan review.' : '',
    });
    add('Notification', `advisor:${student._id}`, { recipient: advisor._id, title: 'Sample advising request', message: `Test request available for ${student.fullName}.`, type: 'ExtraHours', link: '/advisor/students', isRead: false });
  }
  const normal = students.filter(s => s.role === 'Normal Student' && schedules.has(String(s._id)));
  for (const student of normal.slice(0, 5)) {
    const schedule = schedules.get(String(student._id));
    const alternatives = templates.filter(t => sameId(t.term, schedule.term) && t.major === student.major && t.semester === student.currentSemester && t.studyGroup !== schedule.studyGroup && JSON.stringify([...t.courseCodes].sort()) === JSON.stringify(schedule.selectedCourses.map(c => c.courseCode).sort()));
    if (alternatives.length) add('SwapRequest', `swap:${student._id}`, { requesterStudent: student._id, term: schedule.term, requesterGroup: schedule.studyGroup, requesterSchedule: schedule._id, requesterCourseCodes: schedule.selectedCourses.map(c => c.courseCode), desiredGroups: [alternatives[0].studyGroup], status: 'Open' });
  }
  // Validate all generated model records before the first database write.
  for (const [name, documents] of Object.entries(fixtures)) {
    if (!documents.length) throw new Error(`No test records generated for ${name}.`);
    for (const doc of documents) await doc.validate();
  }
  const idsByModel = new Map(Object.entries(fixtures).map(([name, docs]) => [name, new Set(docs.map(d => String(d._id)))]));
  idsByModel.set('User', new Set(usersBefore.map(u => String(u._id))));
  for (const [name, docs] of Object.entries(fixtures)) for (const doc of docs) {
    function verifyReferences(schema, values) {
      schema.eachPath((path, type) => {
        const value = values[path];
        const ref = type.options.ref || type.caster?.options.ref || type.$embeddedSchemaType?.options.ref;
        if (ref && value) for (const item of Array.isArray(value) ? value : [value]) {
          if (!idsByModel.get(ref)?.has(String(item))) throw new Error(`${name}.${path} references a missing ${ref}.`);
        }
        if (type.schema && value) for (const nested of Array.isArray(value) ? value : [value]) verifyReferences(type.schema, nested);
      });
    }
    verifyReferences(doc.schema, doc.toObject());
  }
  for (const schedule of fixtures.Schedule) {
    if (schedule.totalRegisteredHours !== schedule.selectedCourses.reduce((sum, c) => sum + c.creditHours, 0) || schedule.remainingCreditHours !== schedule.allowedCreditHours - schedule.totalRegisteredHours) throw new Error('Schedule hour totals do not match.');
  }
  for (const document of [...fixtures.Schedule, ...fixtures.ScheduleTemplate]) {
    const slots = document.assignedSlots || document.slots;
    for (const [index, slot] of slots.entries()) {
      const offering = fixtures.CourseOffering.find(o => sameId(o._id, slot.courseOffering));
      if (!offering?.slots.some(s => sameId(s._id, slot.slotId) && s.componentType === slot.componentType && s.startTime === slot.startTime && s.endTime === slot.endTime && s.day === slot.day)) throw new Error('Missing or mismatched offering slot.');
      if (slots.slice(index + 1).some(other => other.day === slot.day && other.startTime < slot.endTime && slot.startTime < other.endTime)) throw new Error('Timetable clash in test schedule.');
    }
  }
  for (const offering of fixtures.CourseOffering) for (const slot of offering.slots) {
    const assigned = fixtures.Schedule.reduce((sum, s) => sum + s.assignedSlots.filter(a => sameId(a.courseOffering, offering._id) && sameId(a.slotId, slot._id)).length, 0);
    if (slot.assignedStudentCount !== assigned || slot.remainingCapacity !== slot.maxCapacity - assigned || slot.remainingCapacity < 0) throw new Error('Offering capacity mismatch.');
  }
  console.log('Database:', mongoose.connection.name, apply ? '(apply)' : '(dry run)');
  console.log('Remove non-curriculum courses:', removedCourses.map(c => c.code).join(', ') || 'none');
  console.log(`Curriculum: ${curriculum.length} unique real courses; ${placeholders.length} placeholder rows skipped.`);
  console.table(Object.fromEntries(Object.entries(fixtures).map(([name, docs]) => [name, docs.length])));
  if (apply) {
    if (!backupPath) throw new Error('--backup=<path> is required when applying course cleanup.');
    const backup = { database: mongoose.connection.name, createdAt: now, collections: {} };
    for (const c of await mongoose.connection.db.listCollections().toArray()) {
      if (c.name === models.User.collection.name) continue;
      backup.collections[c.name] = await mongoose.connection.db.collection(c.name).find().toArray();
    }
    await writeFile(backupPath, mongoose.mongo.BSON.EJSON.stringify(backup, { relaxed: false }));
    await mongoose.connection.transaction(async session => {
      const writeCollection = async (name, operations) => {
        if (name === models.User.collection.name) throw new Error('Users are protected.');
        if (operations.length) await mongoose.connection.db.collection(name).bulkWrite(operations, { session });
      };
      // Remove dependent records containing a deleted course, rather than leaving broken references.
      for (const [name, docs] of Object.entries(backup.collections)) {
        const invalid = docs.filter(referencesRemovedCourse);
        if (invalid.length) await writeCollection(name, [{ deleteMany: { filter: { _id: { $in: invalid.map(d => d._id) } } } }]);
      }
      for (const [name, docs] of Object.entries(fixtures)) {
        await writeCollection(models[name].collection.name, docs.map(doc => {
          const values = doc.toObject(); delete values._id; delete values.createdAt;
          return { updateOne: { filter: { _id: doc._id }, update: { $set: values, $setOnInsert: { createdAt: doc.createdAt } }, upsert: true } };
        }));
      }
      await writeCollection(models.AcademicTerm.collection.name, [{ updateMany: { filter: { _id: { $ne: currentTerm._id } }, update: { $set: { isCurrent: false } } } }]);
      const usersAfter = await models.User.collection.find({}, { session }).sort({ _id: 1 }).toArray();
      if (hashUsers(usersAfter) !== usersHash) throw new Error('Users changed; rolling back population.');
      const finalCourses = await models.Course.collection.find({}, { session }).toArray();
      if (finalCourses.length !== curriculum.length || finalCourses.some(c => !approvedCodes.has(c.code))) throw new Error('Curriculum verification failed; rolling back.');
    });
    const usersAfter = await models.User.collection.find().sort({ _id: 1 }).toArray();
    if (hashUsers(usersAfter) !== usersHash) throw new Error('Users changed concurrently while population ran.');
    console.log(`Verified: all ${usersBefore.length} User documents are byte-for-byte unchanged.`);
    for (const [name, model] of Object.entries(models)) console.log(model.collection.name, await model.countDocuments());
    console.log('Population and curriculum cleanup completed. No emails sent.');
  } else console.log('Dry run passed. No database documents changed.');
} catch (error) {
  console.error('Population failed:', error.name === 'ValidationError' ? Object.entries(error.errors).map(([key, value]) => `${key}: ${value.message}`).join('; ') : error.message);
  process.exitCode = 1;
} finally { await mongoose.disconnect(); }
