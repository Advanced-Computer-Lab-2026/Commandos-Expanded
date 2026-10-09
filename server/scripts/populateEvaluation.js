import dotenv from 'dotenv';
import mongoose from 'mongoose';
import dns from 'node:dns';
import bcrypt from 'bcryptjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFile, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadModels, DEVELOPMENT_PASSWORD } from './seedSupport.js';
import { readCurriculum } from './curriculumData.js';
import { validateTerm } from '../services/academicTermService.js';
import { withStudentWorkflows } from '../services/studentWorkflow.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
const apply = process.argv.includes('--apply');
const reportPath = process.argv.find(a => a.startsWith('--report='))?.slice(9);
const curriculumPath = process.argv.find(a => a.startsWith('--curriculum='))?.slice(13);
const now = new Date();
const year = now.getUTCMonth() >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
const academicYear = `${year}/${year + 1}`;
const id = (kind, key) => new mongoose.Types.ObjectId(createHash('sha256').update(`evaluation-2026:${kind}:${key}`).digest('hex').slice(0, 24));
const fixture = {};
let models;
function add(kind, key, fields) {
  const doc = new models[kind]({ _id: id(kind, key), ...fields, createdAt: now, updatedAt: now });
  (fixture[kind] ||= []).push(doc);
  return doc;
}
try {
  if (process.env.NODE_ENV === 'production') throw new Error('Evaluation population is disabled in production.');
  models = await loadModels();
  const { courses: source } = await readCurriculum();
  if (curriculumPath) {
    const currentRows = JSON.parse(await readFile(curriculumPath, 'utf8'));
    const savedRows = JSON.parse(await readFile(new URL('./curriculum-source.json', import.meta.url), 'utf8'));
    const comparable = rows => JSON.stringify(rows.map(r => ({ row: r.row, cells: Object.fromEntries(Object.entries(r.cells).map(([k, v]) => [k, String(v).trim()]).sort()) })));
    assert.equal(comparable(currentRows), comparable(savedRows), 'The workbook curriculum changed; re-extract it before population.');
  }
  // The workbook lists language courses separately without semester assignments.
  // Place successive English skills in semesters 1–4; German follows its code level.
  const languageSemester = { 'AS 102': 1, 'SM 101': 2, 'CPS 402': 3, 'RPW 401': 4 };
  for (const course of source) if (languageSemester[course.code]) {
    course.recommendedSemester = languageSemester[course.code];
    course.cohorts = [{ major: 'Both', semester: course.recommendedSemester }];
  }
  const courses = source.map(s => {
    const { sourceRows, cohortSemesters, cohorts, ...fields } = s;
    return add('Course', s.code, fields);
  });
  // Evaluation DB requires ten electives; the curriculum supplies only xxxx placeholders.
  for (const major of ['CS', 'DMET']) for (let n = 1; n <= 5; n++) {
    const code = `EVAL-${major}-${String(n).padStart(2, '0')}`;
    const semester = n <= 3 ? 9 : 10;
    const fields = { code, name: `${major} Evaluation Elective ${n} (curriculum placeholder)`, creditHours: 4,
      lectureHours: 2, tutorialHours: 2, labHours: 0, totalHours: 4, courseType: 'elective', faculty: 'MET', major,
      recommendedSemester: semester, offeringSeason: semester % 2 ? 'Winter' : 'Spring', prerequisiteCodes: [] };
    source.push({ ...fields, cohorts: [{ major, semester }] });
    courses.push(add('Course', code, fields));
  }
  const byCode = new Map(courses.map(c => [c.code, c]));
  for (const c of courses) c.prerequisites = c.prerequisiteCodes.map(code => byCode.get(code)._id);
  const term = add('AcademicTerm', 'current', { ...validateTerm({ name: `Winter ${year}`, academicYear, season: 'Winter',
    termStartDate: `${year}-09-01`, termEndDate: `${year + 1}-01-31`, teachingStartDate: `${year}-09-15`, teachingEndDate: `${year + 1}-01-15`,
    advisingDeadline: `${year}-12-15T23:59:59Z`, normalStudentSwapDeadline: `${year}-12-15T23:59:59Z` }), isCurrent: true });
  const password = await bcrypt.hash(DEVELOPMENT_PASSWORD, 12);
  const staff = [
    ['Marian Saad', 'dev.admin@guc.edu.eg', 'Administrator'],
    ['Hassan Adel', 'dev.coordinator@guc.edu.eg', 'Coordinator'],
    ['Nadia Salem', 'dev.advisor1@guc.edu.eg', 'Advisor'],
    ['Dina Farouk', 'dev.advisor2@guc.edu.eg', 'Advisor'],
    ['Kareem Mansour', 'dev.advisor3@guc.edu.eg', 'Advisor'],
    ['Omar ElSayed', 'dev.advisor4@guc.edu.eg', 'Advisor'],
    ['Salma Nabil', 'dev.advisor5@guc.edu.eg', 'Advisor'],
  ].map(([fullName, email, role]) => add('User', email, { fullName, email, password, role, isActive: true, isAdvisingActive: role === 'Advisor' }));
  const coordinator = staff[1], advisors = staff.slice(2);
  const instructors = advisors.map((a, n) => add('Instructor', n, { fullName: `Dr. ${a.fullName}`, name: `Dr. ${a.fullName}`, email: `evaluation.instructor${n + 1}@guc.edu.eg` }));
  const advisingNames = ['Ali Hatem', 'Basel Nasser', 'Dalia Ibrahim', 'Fares Hussein', 'Maya Saleh', 'Omar Yassin', 'Laila Samir', 'Nour Ahmed', 'Hana Mahmoud', 'Ziad Mostafa'];
  const normalNames = ['Amr Sharaf', 'Youssef Omar', 'Amira Hassan', 'Youssef Nader', 'Ahmed Khaled', 'Sara Adel', 'Mohamed Tarek', 'Farah Nabil', 'Karim Hossam', 'Nada Sameh', 'Omar Sherif', 'Salma Wael', 'Mostafa Ali', 'Dina Yasser', 'Hassan Ibrahim', 'Mariam Fathy', 'Tarek Samir', 'Lina Mohamed', 'Seif Mahmoud', 'Heba Khaled', 'Khaled Magdy', 'Rana Ahmed', 'Adham Nasser', 'Malak Hany', 'Yassin Emad', 'Nourhan Amr', 'Hady Ashraf', 'Jana Essam', 'Zeyad Osama', 'Reem Hussein'];
  const cohortCourses = (major, semester) => source.filter(c => c.cohorts.some(g => ['Both', major].includes(g.major) && g.semester === semester)).map(c => byCode.get(c.code));
  function history(major, currentSemester, probation) {
    const records = [];
    const startYear = year - Math.floor(currentSemester / 2);
    for (let s = 1; s < currentSemester; s++) for (const c of cohortCourses(major, s)) {
      records.push({ course: c._id, courseCode: c.code, courseName: c.name, grade: probation ? 'D' : 'B',
        academicYear: `${startYear + Math.floor((s - 1) / 2)}/${startYear + Math.floor((s - 1) / 2) + 1}`,
        season: s % 2 ? 'Winter' : 'Spring', creditHours: c.creditHours, outcome: 'Passed' });
    }
    return records;
  }
  const students = [];
  for (const [role, names] of [['Advising Student', advisingNames], ['Normal Student', normalNames]]) for (const [n, fullName] of names.entries()) {
    const advising = role === 'Advising Student';
    const major = ['Amr Sharaf', 'Youssef Omar'].includes(fullName) ? 'CS' : n % 2 ? 'DMET' : 'CS';
    const currentSemester = advising ? [3, 5, 7, 9, 1, 3, 5, 7, 9, 1][n] : [1, 3, 5, 7, 9][Math.floor(n / 2) % 5];
    const probation = advising && n < 2;
    const workflowStatus = advising ? ['Draft', 'Draft', 'Ready for Student Review', 'Processed'][n] || 'Not Started' : 'Schedule Assigned';
    const academicResults = history(major, currentSemester, probation);
    const email = fullName === 'Amr Sharaf' ? 'amr.sharaf@student.guc.edu.eg' : fullName === 'Youssef Omar' ? 'youssef.salaheldin@student.guc.edu.eg' : `eval.${fullName.toLowerCase().replaceAll(' ', '.')}@student.guc.edu.eg`;
    const student = add('User', email, { fullName, email, password, role, studentType: role, isActive: true,
      studentId: `${advising ? '90' : '91'}-${String(10001 + n)}`, faculty: 'MET', major, currentSemester,
      gpa: currentSemester === 1 ? 0.7 : probation ? 4 : 2, academicStanding: probation ? 'Probation' : 'Good Academic Standing',
      studyGroup: advising ? '1' : String(Math.floor(n / 10) + 1), assignedAdvisor: advising ? advisors[n % 5]._id : null,
      creditHourAllowance: probation ? 18 : 34, workflowStatus, blockingStep: workflowStatus === 'Ready for Student Review' ? 'Pending student review' : advising && n !== 3 ? 'Schedule incomplete' : 'None',
      advisingReasons: advising ? [probation ? 'Probation' : 'Transfer from another major/university'] : [],
      academicResults, completedCourses: academicResults.map(({ outcome, courseName, ...record }) => record),
      failedCourses: [], unattendedCourses: [], bachelorProjectEligibility: currentSemester >= 7, walletBalance: 0 });
    students.push(student);
  }
  const offerings = new Map(), templates = new Map();
  const days = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
  const times = [['08:30', '10:00'], ['10:15', '11:45'], ['12:00', '13:30'], ['13:45', '15:15'], ['15:30', '17:00'], ['17:15', '18:45']];
  // Publish the Winter offerings for every curriculum cohort, including language courses.
  for (const s of source.filter(s => s.offeringSeason !== 'Spring')) {
    const c = byCode.get(s.code);
    offerings.set(c.code, add('CourseOffering', c.code, { course: c._id, term: term._id, academicYear, season: 'Winter',
      assignedInstructors: [instructors[offerings.size % instructors.length]._id], eligibleMajorGroups: s.cohorts, isPublished: true, slots: [] }));
  }
  for (const student of students) {
    const advising = student.role === 'Advising Student';
    if (advising && student.workflowStatus === 'Not Started') continue;
    let current = cohortCourses(student.major, student.currentSemester);
    // The two 9th-semester elective positions use two of the five available samples.
    current = current.filter(c => c.courseType !== 'elective' || Number(c.code.slice(-2)) <= 2);
    if (advising && student.academicStanding === 'Probation') {
      let hours = 0;
      current = current.filter(c => { if (hours + c.creditHours > student.creditHourAllowance) return false; hours += c.creditHours; return true; });
    }
    const passed = new Set(student.academicResults.map(r => r.courseCode));
    assert.ok(current.every(c => c.prerequisiteCodes.every(p => passed.has(p))), `${student.fullName}: unmet registration prerequisite`);
    const key = `${student.major}:${student.currentSemester}:${student.studyGroup}:${advising ? student.studentId : 'standard'}`;
    let template = templates.get(key);
    if (!template) {
      const slots = []; let position = 0;
      for (const c of current) {
        const offering = offerings.get(c.code);
        assert.ok(offering, `Missing offering for ${c.code}`);
        for (const componentType of ['lecture', 'tutorial', 'lab'].filter(type => c[`${type}Hours`] > 0)) {
          assert.ok(position < 36, 'Timetable exceeds weekly capacity');
          const groupNumber = advising ? `A${student.studentId}` : `${student.major}${student.currentSemester}G${student.studyGroup}`;
          const [startTime, endTime] = times[position % 6];
          const slot = { _id: id('slot', `${key}:${c.code}:${componentType}`), major: student.major, componentType, groupNumber,
            day: days[Math.floor(position / 6)], startTime, endTime, room: `${student.major}-${student.currentSemester}-${student.studyGroup}-${position + 1}`,
            maxCapacity: 40, assignedStudentCount: 0, remainingCapacity: 40, instructor: instructors[0].fullName };
          offering.slots.push(slot);
          slots.push({ course: c._id, courseOffering: offering._id, slotId: slot._id, componentType, groupNumber, day: slot.day, startTime, endTime, room: slot.room });
          position++;
        }
      }
      template = { slots, current };
      if (!advising) template.document = add('ScheduleTemplate', key, { term: term._id, major: student.major, semester: student.currentSemester,
        studyGroup: student.studyGroup, courseIds: current.map(c => c._id), courseCodes: current.map(c => c.code), slots, isPublished: true });
      templates.set(key, template);
    }
    const hours = current.reduce((sum, c) => sum + c.creditHours, 0);
    if (!advising) student.creditHourAllowance = Math.max(34, hours);
    const reopened = student.workflowStatus === 'Reopened';
    const processed = reopened || student.workflowStatus === 'Processed' || !advising;
    add('Schedule', student.studentId, { student: student._id, term: term._id, scheduleType: advising ? 'Advising' : 'Standard',
      status: reopened ? 'Reopened' : advising ? student.workflowStatus : 'Processed', version: reopened ? 2 : 1,
      sourceTemplate: template.document?._id || null, studyGroup: student.studyGroup,
      selectedCourses: current.map(c => ({ course: c._id, courseCode: c.code, courseName: c.name, creditHours: c.creditHours })),
      assignedSlots: template.slots, totalRegisteredHours: hours, allowedCreditHours: student.creditHourAllowance,
      remainingCreditHours: student.creditHourAllowance - hours, processedAt: processed ? now : null,
      processedBy: processed ? (advising ? advisors[3]._id : coordinator._id) : null,
      reopeningReason: reopened ? 'Evaluation scenario: processed schedule reopened for advisor revision.' : null });
    for (const ref of template.slots) {
      const slot = offerings.get(byCode.get(current.find(c => String(c._id) === String(ref.course)).code).code).slots.id(ref.slotId);
      slot.assignedStudentCount++; slot.remainingCapacity--;
    }
    if (advising) for (const action of reopened ? ['Schedule Created', 'Schedule Processed', 'Schedule Reopened'] : student.workflowStatus === 'Processed' ? ['Schedule Created', 'Schedule Processed'] : student.workflowStatus === 'Ready for Student Review' ? ['Schedule Created', 'Marked Ready for Student Review'] : ['Schedule Created']) {
      const advisor = advisors.find(a => String(a._id) === String(student.assignedAdvisor));
      add('ActivityLog', `${student.studentId}:${action}`, { student: student._id, studentId: student.studentId, action, scheduleVersion: reopened ? 2 : 1,
        staffMember: advisor._id, staffFullName: advisor.fullName, staffEmail: advisor.email, staffRole: advisor.role,
        reopeningReason: action === 'Schedule Reopened' ? 'Evaluation scenario: advisor revision.' : null });
    }
  }
  for (const documents of Object.values(fixture)) for (const document of documents) await document.validate();
  assert.equal(students.filter(s => s.role === 'Advising Student').length, 10);
  assert.equal(students.filter(s => s.role === 'Normal Student').length, 30);
  assert.equal(fixture.Schedule.length, 34);
  const summary = Object.fromEntries(Object.entries(fixture).map(([kind, docs]) => [kind, docs.length]));
  console.log(JSON.stringify({ mode: apply ? 'apply' : 'preview', academicYear, summary }));
  if (apply) {
    dns.setServers(['8.8.8.8', '8.8.4.4']);
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
    assert.equal(mongoose.connection.name, 'test', 'Only the evaluation test database is allowed');
    for (const [kind] of Object.entries(fixture)) assert.equal(await models[kind].countDocuments(), 0, `${kind} is no longer empty; refusing to overwrite data`);
    for (const [kind] of Object.entries(fixture)) await models[kind].createCollection();
    await mongoose.connection.transaction(async session => {
      for (const [kind, documents] of Object.entries(fixture)) await models[kind].collection.insertMany(documents.map(d => d.toObject()), { session });
    });
    const actual = await models.User.find({ role: { $in: ['Normal Student', 'Advising Student'] } }).lean();
    const workflows = await withStudentWorkflows(actual);
    const advising = workflows.filter(s => s.role === 'Advising Student');
    for (const [status, count] of [['Draft', 2], ['Ready for Student Review', 1], ['Processed', 1], ['Not Started', 6]]) assert.equal(advising.filter(s => s.workflowStatus === status).length, count);
    for (const schedule of await models.Schedule.find().lean()) assert.equal(schedule.totalRegisteredHours, schedule.selectedCourses.reduce((sum, c) => sum + c.creditHours, 0));
    console.log('Verified evaluation users, workflow distribution, schedules and registered-credit totals.');
  }
  const users = fixture.User.map(u => {
    const schedule = fixture.Schedule.find(s => String(s.student) === String(u._id));
    return { name: u.fullName, email: u.email, role: u.role, studentId: u.studentId || '', major: u.major || '', semester: u.currentSemester || '',
      advisor: advisors.find(a => String(a._id) === String(u.assignedAdvisor))?.fullName || '', workflowStatus: u.studentType ? u.workflowStatus : '',
      gpa: u.studentType ? u.gpa : '', completedHours: u.completedCourses.reduce((sum, c) => sum + c.creditHours, 0), registeredHours: schedule?.totalRegisteredHours || 0 };
  });
  if (reportPath) await writeFile(reportPath, JSON.stringify({ applied: apply, summary, academicYear, password: DEVELOPMENT_PASSWORD, users }, null, 2));
} finally { await mongoose.disconnect(); }
