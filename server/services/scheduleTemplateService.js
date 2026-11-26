import { defaultOfferingGroups, normalizeOfferingMajor } from '../utils/offeringValidation.js';
import { effectiveSlotMajor, slotAllowsMajor } from '../utils/slotMajor.js';
import { sameOfferingGroup, sameTutorial, meetingsOverlap, tracksAttendTogether } from '../utils/offeringTracks.js';
import { exclusiveGroupKeys, exclusiveGroupConflict } from '../utils/templateGroupReservations.js';
import mongoose from 'mongoose';
import { validateSemesterSeason } from '../utils/semesterSeason.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import Schedule from '../models/Schedule.js';
import User from '../models/User.js';
import ActivityLog from '../models/ActivityLog.js';
import Notification from '../models/Notification.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import FinancialReversalRequest from '../models/FinancialReversalRequest.js';
import { requiredSlotCount } from '../utils/courseSlotRequirements.js';
import { validateProjectCompanionState } from './bachelorProjectService.js';
import { ApiError } from '../utils/ApiError.js';
import { objectId, bodyFields, text, enumeration, number, pagination, searchText, revision } from '../utils/adminValidation.js';

const fields = ['term', 'major', 'semester', 'studyGroup', 'courseIds', 'slots', 'isPublished'];
const majors = ['CS', 'DMET'];
const components = ['lecture', 'tutorial', 'lab'];
const days = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const courseFields = 'code name creditHours lectureHours tutorialHours labHours major recommendedSemester courseType';
const populate = [
  { path: 'term', select: 'name academicYear season isCurrent' },
  { path: 'courseIds', select: courseFields },
  { path: 'slots.course', select: 'code name' },
];
const id = value => objectId(value instanceof mongoose.Types.ObjectId ? String(value) : value);
const slotKey = slot => String(slot.courseOffering) + ':' + String(slot.slotId);
const snapshot = (slot, fallbackMajor = 'Both') => JSON.stringify(['course', 'courseOffering', 'slotId', 'major', 'componentType', 'groupNumber', 'tutorialNumber', 'day', 'startTime', 'endTime', 'room'].map(key => String(key === 'major' ? slot.major || fallbackMajor : slot[key] ?? '')));

async function templateCourses(courses, schedule, student, session) {
  const selected = courses.map(course => ({ course: course._id, courseCode: course.code, courseName: course.name,
    creditHours: course.creditHours, isMandatory: course.courseType === 'core' }));
  const projects = schedule?.selectedCourses.filter(course => course.isBachelorProject) ?? [];
  if (projects.length) {
    const existing = new Map(schedule.selectedCourses.filter(row => !row.isBachelorProject).map(row => [String(row.course), row]));
    if (selected.length !== existing.size || selected.some(row => !existing.has(String(row.course)))) {
      throw new ApiError(409, 'For a Bachelor Project schedule, choose a template containing exactly the registered accompanying courses.');
    }
    await validateProjectCompanionState({ student, term: { _id: schedule.term }, courses }, schedule.selectedCourses, session);
    for (const row of selected) row.extraHoursRequest = existing.get(String(row.course)).extraHoursRequest;
  }
  return [...selected, ...projects];
}

function semester(value) {
  number(value, 'Semester', 1, true);
  if (value > 10) throw new ApiError(400, 'Semester must be between 1 and 10.');
  return value;
}
function group(value) {
  const result = text(value, 'Study group').toUpperCase();
  if (result.length > 50) throw new ApiError(400, 'Study group must be at most 50 characters.');
  return result;
}
function checkRevision(body, document, required = false) {
  if (required && !body.updatedAt) throw new ApiError(400, 'The template updatedAt value is required.');
  if ('updatedAt' in body && (typeof body.updatedAt !== 'string' || !Number.isFinite(Date.parse(body.updatedAt)))) {
    throw new ApiError(400, 'Invalid updatedAt value.');
  }
  revision(body, document);
}

// The client supplies references; all cached course and slot details come from the catalogue.
export function validateTemplate(data) {
  const values = {
    term: id(data.term),
    major: enumeration(data.major, majors, 'major'),
    semester: semester(data.semester),
    studyGroup: group(data.studyGroup),
    isPublished: data.isPublished === undefined ? false : data.isPublished,
  };
  if (typeof values.isPublished !== 'boolean') throw new ApiError(400, 'Publication status must be a boolean.');
  if (!Array.isArray(data.courseIds) || !data.courseIds.length) throw new ApiError(400, 'Select at least one course.');
  values.courseIds = data.courseIds.map(id);
  if (new Set(values.courseIds.map(String)).size !== values.courseIds.length) throw new ApiError(400, 'Duplicate courses are not allowed.');
  if (data.slots !== undefined && !Array.isArray(data.slots)) throw new ApiError(400, 'Slots must be an array.');
  values.slots = (data.slots ?? []).map(slot => {
    const reference = bodyFields(slot, ['courseOffering', 'slotId']);
    return { courseOffering: id(reference.courseOffering), slotId: id(reference.slotId) };
  });
  if (new Set(values.slots.map(slotKey)).size !== values.slots.length) {
    throw new ApiError(400, 'The same slot cannot be selected more than once.');
  }
  return values;
}

function eligible(offering, course, major, cohortSemester) {
  if (!course) return false;
  const groups = offering.eligibleMajorGroups?.length ? offering.eligibleMajorGroups : defaultOfferingGroups(course);
  return groups.some(item => [major, 'Both'].includes(normalizeOfferingMajor(item.major)) && Number(item.semester) === Number(cohortSemester));
}
async function findTerm(termId, session = null) {
  const term = await AcademicTerm.findById(termId).session(session);
  if (!term) throw new ApiError(404, 'Academic term not found.');
  return term;
}
function cohortQuery(query) {
  return {
    term: objectId(query.term),
    major: enumeration(query.major, majors, 'major'),
    semester: semester(Number(query.semester)),
  };
}

export async function templateOptions() {
  const terms = await AcademicTerm.find().select('name academicYear season isCurrent').sort({ isCurrent: -1, termStartDate: -1, _id: 1 }).lean();
  return { terms };
}
export async function listOfferings(query) {
  const cohort = cohortQuery(query);
  const term = await findTerm(cohort.term);
  validateSemesterSeason(cohort.semester, term.season);
  const offerings = await CourseOffering.find({ term: cohort.term, isPublished: true }).populate('course', courseFields).lean();
  const reservations = await ScheduleTemplate.find({ term: cohort.term, ...(query.templateId ? { _id: { $ne: objectId(query.templateId) } } : {}) }).select('slots major').lean();
  const reserved = new Set(reservations.flatMap(template => template.slots.flatMap(slot => exclusiveGroupKeys(slot, template.major))));
  return { items: offerings.filter(offering => eligible(offering, offering.course, cohort.major, cohort.semester)).map(offering => ({ ...offering, slots: offering.slots.filter(slot => slotAllowsMajor(slot, cohort.major, offering.eligibleMajorGroups) && (!query.studyGroup || sameOfferingGroup(slot.groupNumber, query.studyGroup))).map(value => { const slot = { ...value, major: effectiveSlotMajor(value, offering.eligibleMajorGroups) }; if (slot.componentType === 'lecture') delete slot.tutorialNumber; return { ...slot, reservedByOtherTemplate: exclusiveGroupKeys({ ...slot, courseOffering: offering._id }, cohort.major).some(key => reserved.has(key)) }; }) })).sort((a, b) => a.course.code.localeCompare(b.course.code)) };
}
export async function listTemplates(query) {
  const { page, limit } = pagination(query);
  const filter = {};
  if (query.term) filter.term = objectId(query.term);
  if (query.major) filter.major = enumeration(query.major, majors, 'major');
  if (query.semester) filter.semester = semester(Number(query.semester));
  if (query.studyGroup) filter.studyGroup = group(query.studyGroup);
  if (query.isPublished !== undefined && query.isPublished !== '') {
    enumeration(query.isPublished, ['true', 'false'], 'publication status');
    filter.isPublished = query.isPublished === 'true';
  }
  const [items, total] = await Promise.all([
    ScheduleTemplate.find(filter).populate(populate).sort({ semester: 1, major: 1, studyGroup: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    ScheduleTemplate.countDocuments(filter),
  ]);
  return { items, total, page, limit };
}
export async function getTemplate(templateId) {
  const template = await ScheduleTemplate.findById(objectId(templateId)).populate(populate).lean();
  if (!template) throw new ApiError(404, 'Schedule template not found.');
  return template;
}

async function buildTemplate(values, session, templateId = null) {
  const term = await findTerm(values.term, session);
  validateSemesterSeason(values.semester, term.season);
  const courses = await Course.find({ _id: { $in: values.courseIds } }).select(courseFields).session(session).lean();
  const courseById = new Map(courses.map(course => [String(course._id), course]));
  if (courses.length !== values.courseIds.length) throw new ApiError(400, 'A selected course no longer exists.');
  const offerings = await CourseOffering.find({ term: values.term, course: { $in: values.courseIds }, isPublished: true }).session(session).lean();
  const available = offerings.filter(offering => eligible(offering, courseById.get(String(offering.course)), values.major, values.semester));
  const byCourse = new Map(available.map(offering => [String(offering.course), offering]));
  if (values.courseIds.some(courseId => !byCourse.has(String(courseId)))) {
    throw new ApiError(400, 'Every selected course needs a published offering eligible for this major and semester in the selected term.');
  }
  const byOffering = new Map(available.map(offering => [String(offering._id), offering]));
  const slots = values.slots.map(reference => {
    const offering = byOffering.get(String(reference.courseOffering));
    const slot = offering?.slots.find(item => String(item._id) === String(reference.slotId));
    if (!slot) throw new ApiError(400, 'A selected slot does not belong to an eligible published offering in this template.');
    if (!slotAllowsMajor(slot, values.major, offering.eligibleMajorGroups)) throw new ApiError(400, 'Selected slot is not eligible for the template major.');
    if (!sameOfferingGroup(slot.groupNumber, values.studyGroup)) throw new ApiError(400, 'Every selected slot must match the template group number.');
    if (slot.componentType !== 'lecture' && !String(slot.tutorialNumber ?? '').trim()) throw new ApiError(400, 'Every tutorial and lab slot needs a tutorial number.');
    const course = courseById.get(String(offering.course));
    if (!components.includes(slot.componentType) || !(course[slot.componentType + 'Hours'] > 0)) {
      throw new ApiError(400, 'This slot is not a required component of its course.');
    }
    if (!days.includes(slot.day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(slot.endTime) || slot.startTime >= slot.endTime) {
      throw new ApiError(400, 'A selected offering slot has invalid day or time details.');
    }
    if ([slot.groupNumber, slot.room].some(value => typeof value !== 'string' || !value.trim())) {
      throw new ApiError(400, 'A selected offering slot must have a group number and room.');
    }
    return {
      course: course._id, courseOffering: offering._id, slotId: slot._id,
      major: effectiveSlotMajor(slot, offering.eligibleMajorGroups), componentType: slot.componentType, groupNumber: slot.groupNumber, tutorialNumber: slot.componentType === 'lecture' ? undefined : slot.tutorialNumber,
      day: slot.day, startTime: slot.startTime, endTime: slot.endTime, room: slot.room,
    };
  });
  for (let left = 0; left < slots.length; left++) {
    for (let right = left + 1; right < slots.length; right++) {
      const a = slots[left], b = slots[right];
      if (meetingsOverlap(a, b) && tracksAttendTogether(a, b)) {
        throw new ApiError(400, 'Selected slots overlap. Choose a timetable without clashes.');
      }
    }
  }
  if (values.isPublished) {
    for (const course of courses) {
      const courseSlots = slots.filter(slot => String(slot.course) === String(course._id));
      const tracks = [...new Set(courseSlots.filter(slot => slot.componentType !== 'lecture').map(slot => slot.tutorialNumber))];
      for (const component of components) {
        const required = requiredSlotCount(course, component);
        const selectedTracks = component === 'lecture' || !tracks.length ? [null] : tracks;
        for (const track of selectedTracks) {
          const count = courseSlots.filter(slot => slot.componentType === component && (component === 'lecture' || track === null || sameTutorial(slot.tutorialNumber, track))).length;
          if (count !== required) throw new ApiError(400, `${course.code} requires ${required} ${component} slot(s)${track ? ' for tutorial/lab ' + track : ''}; ${count} selected. Assign every required meeting before publishing.`);
        }
      }
    }
  }
  const otherTemplates = await ScheduleTemplate.find({ term: values.term, 'slots.courseOffering': { $in: available.map(offering => offering._id) }, ...(templateId ? { _id: { $ne: templateId } } : {}) }).select('slots major').session(session).lean();
  const reservationError = exclusiveGroupConflict(slots, otherTemplates, values.major);
  if (reservationError) throw new ApiError(409, reservationError);
  // These writes serialize competing reservations before template persistence.
  // A transaction retry checks reservations again against the winning template.
  // Serialize catalogue/offering changes with validation and seat allocation.
  await Course.updateMany({ _id: { $in: values.courseIds } }, { $inc: { __v: 1 } }, { session, timestamps: false });
  await CourseOffering.updateMany({ _id: { $in: available.map(offering => offering._id) } }, { $inc: { __v: 1 } }, { session, timestamps: false });
  return {
    values: { ...values, courseCodes: values.courseIds.map(courseId => courseById.get(String(courseId)).code), slots },
    courses: values.courseIds.map(courseId => courseById.get(String(courseId))),
    offerings: byOffering,
  };
}
function references(template) {
  return {
    ...Object.fromEntries(fields.map(field => [field, template[field]])),
    slots: template.slots.map(slot => ({ courseOffering: slot.courseOffering, slotId: slot.slotId })),
  };
}
async function checkDuplicate(values, excludedId, session) {
  const filter = { term: values.term, major: values.major, semester: values.semester, studyGroup: values.studyGroup };
  if (excludedId) filter._id = { $ne: excludedId };
  if (await ScheduleTemplate.exists(filter).session(session)) throw new ApiError(409, 'A template already exists for this term, major, semester and study group.');
}
async function templateTransaction(action) {
  try { return await ScheduleTemplate.db.transaction(action); }
  catch (error) {
    if (error.code === 11000 && error.keyPattern?.studyGroup) {
      throw new ApiError(409, 'A template already exists for this term, major, semester and study group.');
    }
    throw error;
  }
}
export async function createTemplate(body) {
  const input = validateTemplate(bodyFields(body, fields));
  const templateId = await templateTransaction(async session => {
    await checkDuplicate(input, null, session);
    const built = await buildTemplate(input, session);
    const [template] = await ScheduleTemplate.create([built.values], { session });
    return template._id;
  });
  return getTemplate(String(templateId));
}
async function templateScheduleFilter(template, session) {
  // Shared meeting references alone do not identify which template owns a schedule.
  const students = await User.find({ role: 'Normal Student', major: template.major }).select('_id').session(session).lean();
  return { term: template.term, scheduleType: 'Standard', $or: [
    { sourceTemplate: template._id },
    { sourceTemplate: null, studyGroup: template.studyGroup, student: { $in: students.map(student => student._id) } },
  ] };
}
async function hasAssignments(template, session) {
  return Boolean(await Schedule.exists({ ...(await templateScheduleFilter(template, session)), status: 'Processed' }).session(session));
}
export async function updateTemplate(templateId, body, actor) {
  objectId(templateId);
  const changes = bodyFields(body, [...fields, 'updatedAt']);
  const savedId = await templateTransaction(async session => {
    const template = await ScheduleTemplate.findById(templateId).session(session);
    if (!template) throw new ApiError(404, 'Schedule template not found.');
    checkRevision(changes, template);
    const { updatedAt, ...patch } = changes;
    void updatedAt;
    const input = validateTemplate({ ...references(template), ...patch });
    const identityChanged = ['term', 'major', 'semester', 'studyGroup'].some(field => String(input[field]) !== String(template[field]));
    if ((identityChanged || (template.isPublished && !input.isPublished)) && await hasAssignments(template, session)) {
      throw new ApiError(409, 'An assigned group cannot be renamed, moved or unpublished while it has processed schedules.');
    }
    const nextKeys = new Set(input.slots.map(slotKey));
    const removed = template.slots.filter(slot => !nextKeys.has(slotKey(slot)));
    for (const slot of removed) {
      if (await Schedule.exists({ ...(await templateScheduleFilter(template, session)), assignedSlots: { $elemMatch: { courseOffering: slot.courseOffering, slotId: slot.slotId } } }).session(session)) {
        throw new ApiError(409, 'Cannot remove a slot assigned to a normal student. Reassign the student before removing it from the template.');
      }
    }
    await checkDuplicate(input, template._id, session);
    const built = await buildTemplate(input, session, template._id);
    await syncTemplateSchedules(template, built, session, actor);
    template.set(built.values);
    await template.save({ session });
    return template._id;
  });
  return getTemplate(String(savedId));
}

async function syncTemplateSchedules(template, built, session, actor) {
  const schedules = await Schedule.find({ term: template.term, scheduleType: 'Standard', status: 'Processed',
    $or: [{ sourceTemplate: template._id }, { sourceTemplate: null }] }).session(session);
  const nextKeys = new Set(built.values.slots.map(slotKey));
  for (const schedule of schedules) {
    const student = await User.findById(schedule.student).session(session);
    if (student?.role !== 'Normal Student') continue;
    if (!schedule.sourceTemplate && (!sameOfferingGroup(schedule.studyGroup, template.studyGroup)
      || student.major !== template.major || student.currentSemester !== template.semester)) continue;
    if (schedule.assignedSlots.some(slot => !nextKeys.has(slotKey(slot)))) {
      throw new ApiError(409, 'Cannot remove a slot assigned to a normal student. Reassign the student before removing it from the template.');
    }
    let tutorialNumber = schedule.tutorialNumber;
    if (!tutorialNumber) {
      const numbers = [...new Set(schedule.assignedSlots.filter(slot => slot.componentType !== 'lecture').map(slot => slot.tutorialNumber).filter(Boolean))];
      if (numbers.length === 1) tutorialNumber = numbers[0];
      else if (built.values.slots.some(slot => slot.componentType !== 'lecture')) throw new ApiError(409, 'An assigned student has no identifiable tutorial track. Reassign the student before editing this template.');
    }
    const personalSlots = built.values.slots.filter(slot => slot.componentType === 'lecture' || sameTutorial(slot.tutorialNumber, tutorialNumber));
    for (const course of built.courses) for (const component of ['tutorial', 'lab']) {
      if (built.values.slots.some(slot => String(slot.course) === String(course._id) && slot.componentType === component)
        && !personalSlots.some(slot => String(slot.course) === String(course._id) && slot.componentType === component)) {
        throw new ApiError(409, 'The updated template has no matching tutorial/lab track for an assigned student.');
      }
    }
    const selectedCourses = await templateCourses(built.courses, schedule, student, session);
    const total = selectedCourses.reduce((sum, course) => sum + course.creditHours, 0);
    // Each student reads fresh capacities so allocations made earlier in this transaction are included.
    await changeSeats(schedule.assignedSlots, personalSlots, new Map(), session);
    schedule.set({ sourceTemplate: template._id, tutorialNumber, selectedCourses, assignedSlots: personalSlots,
      totalRegisteredHours: total, extraCreditHours: Math.max(0, total - schedule.allowedCreditHours),
      remainingCreditHours: Math.max(0, schedule.allowedCreditHours - total), version: schedule.version + 1 });
    await schedule.save({ session });
    if (actor) await ActivityLog.create([{ student: student._id, studentId: student.studentId || String(student._id), action: 'Schedule Updated', scheduleVersion: schedule.version,
      staffMember: actor._id, staffFullName: actor.fullName, staffEmail: actor.email, staffRole: actor.role, metadata: { template: template._id } }], { session });
  }
}

export async function listStudents(query) {
  const cohort = cohortQuery(query), { page, limit } = pagination(query);
  await findTerm(cohort.term);
  const filter = { role: 'Normal Student', isActive: true, major: cohort.major, currentSemester: cohort.semester };
  const search = searchText(query.search);
  if (search) filter.$or = ['fullName', 'studentId', 'email'].map(field => ({ [field]: { $regex: search, $options: 'i' } }));
  const [students, total] = await Promise.all([
    User.find(filter).select('fullName studentId email major currentSemester').sort({ fullName: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    User.countDocuments(filter),
  ]);
  const schedules = await Schedule.find({ term: cohort.term, student: { $in: students.map(student => student._id) }, scheduleType: 'Standard' }).select('student studyGroup tutorialNumber version status').lean();
  const byStudent = new Map(schedules.map(schedule => [String(schedule.student), schedule]));
  return {
    items: students.map(student => ({ ...student, studyGroup: byStudent.get(String(student._id))?.studyGroup ?? null, tutorialNumber: byStudent.get(String(student._id))?.tutorialNumber ?? null, scheduleVersion: byStudent.get(String(student._id))?.version ?? 0, scheduleStatus: byStudent.get(String(student._id))?.status ?? null })),
    total, page, limit,
  };
}

async function changeSeats(previousSlots, nextSlots, offerings, session) {
  const previous = new Map(previousSlots.map(slot => [slotKey(slot), slot]));
  const next = new Map(nextSlots.map(slot => [slotKey(slot), slot]));
  // Validate every affected allocation; shared slots stay allocated even when full.
  for (const key of [...new Set([...previous.keys(), ...next.keys()])].sort()) {
    const reserve = next.has(key), slot = (reserve ? next : previous).get(key);
    const offeringId = String(slot.courseOffering);
    if (!offerings.has(offeringId)) {
      offerings.set(offeringId, await CourseOffering.findById(offeringId).session(session).lean());
    }
    const selected = offerings.get(offeringId)?.slots.find(item => String(item._id) === String(slot.slotId));
    if (!selected) throw new ApiError(409, 'The previous slot allocation changed. Reload before reassigning.');
    if (!Number.isInteger(selected.maxCapacity) || selected.maxCapacity < 0 || !Number.isInteger(selected.assignedStudentCount) || selected.assignedStudentCount < 0 || selected.assignedStudentCount > selected.maxCapacity || !Number.isInteger(selected.remainingCapacity) || selected.remainingCapacity < 0 || selected.remainingCapacity !== selected.maxCapacity - selected.assignedStudentCount) {
      throw new ApiError(409, 'An affected slot has inconsistent capacity values. Review its offering before assigning students.');
    }
    if (previous.has(key) && selected.assignedStudentCount < 1) {
      throw new ApiError(409, 'The previous slot allocation changed. Reload before reassigning.');
    }
    if (previous.has(key) && next.has(key)) continue;
    if (reserve && selected.remainingCapacity < 1) throw new ApiError(409, 'A selected slot is full. No student assignment was changed.');
    const condition = {
      _id: slot.slotId, maxCapacity: selected.maxCapacity,
      assignedStudentCount: selected.assignedStudentCount, remainingCapacity: selected.remainingCapacity,
    };
    const result = await CourseOffering.updateOne(
      { _id: slot.courseOffering, ...(reserve ? { isPublished: true } : {}), slots: { $elemMatch: condition } },
      { $inc: { 'slots.$.assignedStudentCount': reserve ? 1 : -1, 'slots.$.remainingCapacity': reserve ? -1 : 1 } },
      { session }
    );
    if (result.modifiedCount !== 1) throw new ApiError(409, reserve ? 'A selected slot is full. No student assignment was changed.' : 'The previous slot allocation changed. Reload before reassigning.');
  }
}
export async function assignStudentGroup(templateId, studentId, body, actor) {
  objectId(templateId); objectId(studentId);
  const input = bodyFields(body, ['updatedAt', 'expectedGroup', 'expectedVersion', 'tutorialNumber']);
  if (!('expectedGroup' in input) || (input.expectedGroup !== null && typeof input.expectedGroup !== 'string')) throw new ApiError(400, 'The current group (or null) is required.');
  number(input.expectedVersion, 'Current schedule version', 0, true);
  const tutorialNumber = text(input.tutorialNumber, 'Tutorial number');
  return templateTransaction(async session => {
    const template = await ScheduleTemplate.findById(templateId).session(session);
    if (!template) throw new ApiError(404, 'Schedule template not found.');
    checkRevision(input, template, true);
    if (!template.isPublished) throw new ApiError(409, 'Publish this template before assigning students.');
    const student = await User.findById(studentId).select('fullName studentId role isActive major currentSemester studyGroup creditHourAllowance').session(session);
    if (!student) throw new ApiError(404, 'Student not found.');
    if (student.role !== 'Normal Student' || !student.isActive) throw new ApiError(400, 'Only active normal students can be assigned to standard groups.');
    if (student.major !== template.major || student.currentSemester !== template.semester) throw new ApiError(400, 'The student must have the same major and semester as the template.');
    let schedule = await Schedule.findOne({ student: student._id, term: template.term }).session(session);
    if (schedule && schedule.scheduleType !== 'Standard') throw new ApiError(409, 'This student already has an advising schedule in this term.');
    const previousGroup = schedule?.studyGroup ?? null;
    if (previousGroup !== input.expectedGroup || (schedule?.version ?? 0) !== input.expectedVersion) {
      throw new ApiError(409, 'The student assignment changed. Reload before assigning.');
    }
    if (String(schedule?.sourceTemplate) === String(template._id) && sameTutorial(schedule?.tutorialNumber, tutorialNumber) && schedule?.status === 'Processed') throw new ApiError(409, 'This student is already assigned to this group and tutorial.');
    const built = await buildTemplate(validateTemplate(references(template)), session, template._id);
    if (built.values.slots.length !== template.slots.length || built.values.courseCodes.length !== template.courseCodes.length || built.values.slots.some((slot, index) => snapshot(slot) !== snapshot(template.slots[index], slot.major)) || built.values.courseCodes.some((code, index) => code !== template.courseCodes[index])) {
      throw new ApiError(409, 'The published template differs from its course offerings. Edit and publish it again before assigning students.');
    }
    const personalSlots = built.values.slots.filter(slot => slot.componentType === 'lecture' || sameTutorial(slot.tutorialNumber, tutorialNumber));
    for (const course of built.courses) for (const component of ['tutorial', 'lab']) {
      if (built.values.slots.some(slot => String(slot.course) === String(course._id) && slot.componentType === component) &&
          !personalSlots.some(slot => String(slot.course) === String(course._id) && slot.componentType === component)) {
        throw new ApiError(400, 'Tutorial ' + tutorialNumber + ' has no matching ' + component + ' slots for ' + course.code + ' in this template.');
      }
    }
    if (built.values.slots.some(slot => slot.componentType !== 'lecture') && !personalSlots.some(slot => slot.componentType !== 'lecture')) throw new ApiError(400, 'Choose a tutorial number included in this template.');
    const hasProject = schedule?.selectedCourses.some(row => row.isBachelorProject);
    if (hasProject) {
      const scope = { student: student._id, term: template.term };
      if (await ExtraHoursRequest.exists({ ...scope, coordinatorDecision: { $in: ['Pending', 'Approved'] },
        isHoursActivated: { $ne: true }, settlementStatus: { $nin: ['Cancelled', 'Refunded'] } }).session(session)
        || await FinancialReversalRequest.exists({ ...scope, status: 'Pending' }).session(session)) {
        throw new ApiError(409, 'Resolve pending extra-hours requests and reversals before processing this Bachelor Project schedule.');
      }
    }
    const selectedCourses = await templateCourses(built.courses, schedule, student, session);
    // Conflicting template edits and assignments retry against a fresh published record.
    await ScheduleTemplate.updateOne({ _id: template._id }, { $inc: { __v: 1 } }, { session, timestamps: false });
    const reserved = schedule?.status === 'Processed' ? schedule.assignedSlots
      : schedule?.assignedSlots.filter(slot => slot.capacityReserved) ?? [];
    await changeSeats(reserved, personalSlots, built.offerings, session);
    const total = built.courses.reduce((sum, course) => sum + course.creditHours, 0);
    const allowed = hasProject ? 0 : student.creditHourAllowance ?? 34;
    const values = {
      student: student._id, term: template.term, sourceTemplate: template._id,
      scheduleType: 'Standard', status: 'Processed', studyGroup: template.studyGroup, tutorialNumber,
      version: schedule ? schedule.version + 1 : 1,
      selectedCourses,
      assignedSlots: personalSlots,
      totalRegisteredHours: total, allowedCreditHours: allowed,
      extraCreditHours: Math.max(0, total - allowed), remainingCreditHours: Math.max(0, allowed - total),
      validationIssues: [], reopeningReason: null, processedAt: new Date(), processedBy: actor._id,
    };
    if (schedule) { schedule.set(values); await schedule.save({ session }); }
    else { [schedule] = await Schedule.create([values], { session }); }
    const result = await User.updateOne(
      { _id: student._id, role: 'Normal Student', isActive: true, major: template.major, currentSemester: template.semester },
      { $set: { studyGroup: template.studyGroup, workflowStatus: 'Schedule Assigned', blockingStep: 'None' } },
      { session, runValidators: true }
    );
    if (result.matchedCount !== 1) throw new ApiError(409, 'The student cohort changed. Reload before assigning.');
    await ActivityLog.create([{
      student: student._id, studentId: student.studentId || String(student._id), action: 'Schedule Processed', scheduleVersion: schedule.version,
      staffMember: actor._id, staffFullName: actor.fullName, staffEmail: actor.email, staffRole: actor.role,
      metadata: { template: template._id, previousGroup, newGroup: template.studyGroup, tutorialNumber, term: template.term },
    }], { session });
    await Notification.create([{ recipientId: student._id, category: 'Schedule Processed',
      title: 'Your schedule is ready', message: `Your schedule for group ${template.studyGroup}, tutorial ${tutorialNumber}, has been processed.`,
      actionLink: '/student/schedule' }], { session });
    return { student: { id: student._id, fullName: student.fullName, studyGroup: template.studyGroup, tutorialNumber }, schedule: schedule.toObject(), previousGroup };
  });
}
