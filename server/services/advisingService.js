import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import StudentPreference from '../models/StudentPreference.js';
import Schedule from '../models/Schedule.js';
import MandatoryRemovalRequest from '../models/MandatoryRemovalRequest.js';
import { listStudents, getStudentDetail } from './studentDetailService.js';
import { ApiError } from '../utils/ApiError.js';
import { requireActor, validateId, referenceId, transcriptTarget, validatePreferences,
  assertPreferenceDeadline, preferenceRuleNotice, mandatoryCandidates } from '../utils/advisingRules.js';

const staff = ['Advisor', 'Coordinator', 'Administrator'];
const termFields = 'name academicYear season advisingDeadline isCurrent termStartDate';

async function student(id, fields = '_id') {
  validateId(id);
  const value = await User.findOne({ _id: id, role: 'Advising Student' }).select(fields).lean();
  if (!value) throw new ApiError(404, 'Advising student not found.');
  return value;
}

async function term(id) {
  if (id !== undefined) validateId(id);
  const values = await AcademicTerm.find(id ? { _id: id } : { isCurrent: true }).select(termFields).limit(2).lean();
  if (values.length > 1) throw new ApiError(409, 'Multiple current academic terms are configured.');
  if (!values.length) throw new ApiError(409, 'No applicable academic term is configured.');
  return values[0];
}

export async function listAdvisingStudents(actor, query) {
  requireActor(actor, staff);
  // Reuse the current team's safe, escaped, paginated search without extending its role permissions.
  return listStudents({ ...query, studentType: 'Advising Student' });
}

export async function getAdvisingDetail(actor, id) {
  requireActor(actor, staff);
  await student(id);
  return { student: await getStudentDetail(id) };
}

export async function getAdvisingTerms(actor) {
  requireActor(actor, staff);
  const terms = await AcademicTerm.find().select(termFields).sort({ termStartDate: -1, _id: -1 }).lean();
  return { terms };
}

async function preferencesFor(studentId, termId) {
  const academicTerm = await term(termId);
  const preference = await StudentPreference.findOne({ student: studentId, term: academicTerm._id })
    .select('preferredDays avoidedDays preferredTimeRanges avoidedTimeRanges preferredGroups desiredDaysOff optionalNote priorityRank priorityOrder updatedAt').lean();
  return { term: academicTerm, preference, priorityOrder: preference?.priorityOrder ?? null,
    priorityOrderAvailable: preference?.priorityOrder !== undefined && preference?.priorityOrder !== null,
    notice: preferenceRuleNotice };
}

export async function getMyPreferences(actor) {
  requireActor(actor, ['Advising Student']);
  await student(referenceId(actor));
  return preferencesFor(referenceId(actor));
}

export async function saveMyPreferences(actor, body, now = () => new Date()) {
  requireActor(actor, ['Advising Student']);
  const id = referenceId(actor);
  await student(id);
  const { values, priorityOrder } = validatePreferences(body);
  const selected = await term();
  assertPreferenceDeadline(selected, now());
  await StudentPreference.init();
  // One submission document stores both preferences and ranking. The transaction
  // aborts if the deadline expires before the write finishes; MongoDB must support transactions.
  await StudentPreference.db.transaction(async session => {
    const current = await AcademicTerm.findOne({ _id: selected._id, isCurrent: true }).session(session);
    if (!current) throw new ApiError(409, 'The current term changed. Reload before saving.');
    assertPreferenceDeadline(current, now());
    await StudentPreference.findOneAndUpdate({ student: id, term: current._id },
      { $set: { ...values, priorityOrder } },
      { upsert: true, returnDocument: 'after', runValidators: true, session });
    assertPreferenceDeadline(current, now());
  });
  return preferencesFor(id, referenceId(selected));
}

export async function getStudentPreferences(actor, id, termId) {
  requireActor(actor, staff);
  await student(id);
  return preferencesFor(id, termId);
}

export async function getDraftContext(actor, id, termId) {
  requireActor(actor, staff);
  await student(id);
  const academicTerm = await term(termId);
  const schedule = await Schedule.findOne({ student: id, term: academicTerm._id, scheduleType: 'Advising' })
    .select('status version selectedCourses assignedSlots allowedCreditHours totalRegisteredHours updatedAt')
    .populate('selectedCourses.course', 'code name creditHours').lean();
  // Absence is real data. Merely inspecting preferences never creates a Schedule.
  return { term: academicTerm, schedule };
}

export async function getMandatoryCandidates(actor, id, termId) {
  requireActor(actor, staff);
  const target = await student(id, 'failedCourses unattendedCourses');
  const academicTerm = await term(termId);
  const ids = [...new Set([...(target.failedCourses ?? []), ...(target.unattendedCourses ?? [])].map(referenceId))];
  const [courses, removals] = await Promise.all([
    Course.find({ _id: { $in: ids } }).select('code name creditHours').lean(),
    MandatoryRemovalRequest.find({ student: id, term: academicTerm._id, status: 'Approved' })
      .select('course status reviewedAt coordinatorResponseNote').lean(),
  ]);
  return { term: academicTerm, candidates: mandatoryCandidates(target, courses, removals) };
}

function validYear(value) {
  return typeof value === 'string' && /^\d{4}\/\d{4}$/.test(value)
    && Number(value.slice(5)) === Number(value.slice(0, 4)) + 1;
}

async function academicRecord(actor, id) {
  const target = transcriptTarget(actor, id);
  const record = await User.findOne({ _id: target, role: 'Advising Student' })
    .select('fullName studentId major faculty currentSemester gpa completedCourses')
    .populate('completedCourses.course', 'code name creditHours').lean();
  if (!record) throw new ApiError(404, 'Advising student not found.');
  return record;
}

function yearsFor(record) {
  return [...new Set(record.completedCourses.map(row => row.academicYear).filter(validYear))].sort().reverse();
}

export async function getTranscriptYears(actor, id) {
  const record = await academicRecord(actor, id);
  return { years: yearsFor(record), unclassifiedRows: record.completedCourses.filter(row => !validYear(row.academicYear)).length };
}

// Req 56: the only annual transcript data method. JSON display and PDF call this exact method.
export async function getAnnualTranscript(requester, studentId, academicYear) {
  if (!validYear(academicYear)) throw new ApiError(400, 'Select an academic year in YYYY/YYYY format with consecutive years.');
  const record = await academicRecord(requester, studentId);
  const years = yearsFor(record);
  if (!years.includes(academicYear)) throw new ApiError(404, 'No stored transcript exists for that academic year.');
  return {
    student: { id: referenceId(record), fullName: record.fullName, studentId: record.studentId ?? null,
      major: record.major ?? null, faculty: record.faculty ?? null, currentSemester: record.currentSemester ?? null, gpa: record.gpa ?? null },
    academicYear,
    courses: record.completedCourses.filter(row => row.academicYear === academicYear).map(row => ({
      courseCode: row.courseCode || row.course?.code || null, courseName: row.course?.name ?? null,
      season: row.season ?? null, grade: row.grade ?? null,
      creditHours: row.creditHours ?? row.course?.creditHours ?? null,
    })),
  };
}
