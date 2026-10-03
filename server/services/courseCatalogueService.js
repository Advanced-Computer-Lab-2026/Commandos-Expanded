import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import User from '../models/User.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import ExitExamRequest from '../models/ExitExamRequest.js';
import MandatoryRemovalRequest from '../models/MandatoryRemovalRequest.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import GraduationPlan from '../models/GraduationPlan.js';
import SwapRequest from '../models/SwapRequest.js';
import { ApiError } from '../utils/ApiError.js';
import { objectId, bodyFields, text, enumeration, number, pagination, searchText, revision } from '../utils/adminValidation.js';

const fields = ['code', 'name', 'creditHours', 'lectureHours', 'tutorialHours', 'labHours', 'totalHours', 'courseType', 'faculty', 'major', 'recommendedSemester', 'offeringSeason', 'prerequisites'];
const populate = { path: 'prerequisites', select: 'code name' };
export function validateCourse(data) {
  const result = { ...data, code: text(data.code, 'Code').toUpperCase(), name: text(data.name, 'Name'), faculty: text(data.faculty ?? 'MET', 'Faculty'), major: data.major ?? 'Both' };
  for (const field of ['courseType', 'major', 'offeringSeason']) enumeration(result[field], Course.schema.path(field).enumValues, field);
  number(result.creditHours, 'Credit hours', 0.5);
  for (const field of ['lectureHours', 'tutorialHours', 'labHours']) result[field] = number(data[field] ?? 0, field);
  result.totalHours = result.lectureHours + result.tutorialHours + result.labHours;
  if (result.creditHours !== result.totalHours) throw new ApiError(400, 'Credit hours must equal the sum of lecture, tutorial and lab hours.');
  if (data.totalHours !== undefined && data.totalHours !== result.totalHours) throw new ApiError(400, 'Total hours must equal lecture, tutorial and lab hours.');
  number(result.recommendedSemester, 'Recommended semester', 1, true);
  if (result.recommendedSemester > 8) throw new ApiError(400, 'Recommended semester must be between 1 and 8.');
  if (!Array.isArray(data.prerequisites ?? [])) throw new ApiError(400, 'Prerequisites must be an array of course IDs.');
  result.prerequisites = (data.prerequisites ?? []).map(id => objectId(String(id)));
  if (new Set(result.prerequisites.map(String)).size !== result.prerequisites.length) throw new ApiError(400, 'Duplicate prerequisites are not allowed.');
  return result;
}
export async function listCourses(query) {
  const { page, limit } = pagination(query), filter = {};
  const search = searchText(query.search);
  if (search) filter.$or = ['code', 'name'].map(key => ({ [key]: { $regex: search, $options: 'i' } }));
  for (const key of ['courseType', 'major', 'offeringSeason']) if (query[key]) filter[key] = enumeration(query[key], Course.schema.path(key).enumValues, key);
  const [items, total] = await Promise.all([Course.find(filter).populate(populate).sort({ code: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(), Course.countDocuments(filter)]);
  return { items, total, page, limit };
}
export async function getCourse(id) {
  const course = await Course.findById(objectId(id)).populate(populate);
  if (!course) throw new ApiError(404, 'Course not found.');
  return course;
}
async function prerequisites(values, id, session) {
  const all = await Course.find().select('_id code prerequisites').session(session).lean();
  const map = new Map(all.map(c => [String(c._id), c]));
  for (const ref of values.prerequisites) {
    if (!map.has(String(ref))) throw new ApiError(400, 'A selected prerequisite no longer exists.');
    const pending = [String(ref)], seen = new Set();
    while (pending.length) {
      const current = pending.pop();
      if (current === String(id)) throw new ApiError(400, 'Prerequisites cannot contain the course itself or a circular dependency.');
      if (seen.has(current)) continue;
      seen.add(current);
      pending.push(...(map.get(current)?.prerequisites ?? []).map(String));
    }
  }
  values.prerequisiteCodes = values.prerequisites.map(ref => map.get(String(ref)).code);
  // Serialize competing catalogue edits/deletes that share prerequisite records.
  if (values.prerequisites.length) await Course.updateMany({ _id: { $in: values.prerequisites } }, { $inc: { __v: 1 } }, { session, timestamps: false });
}
export async function createCourse(body) {
  const values = validateCourse(bodyFields(body, fields));
  return Course.db.transaction(async session => {
    await prerequisites(values, null, session);
    const [course] = await Course.create([values], { session });
    return course.populate(populate);
  });
}
export async function updateCourse(id, body) {
  objectId(id);
  const changes = bodyFields(body, [...fields, 'updatedAt']);
  return Course.db.transaction(async session => {
    const course = await Course.findById(id).session(session);
    if (!course) throw new ApiError(404, 'Course not found.');
    revision(changes, course);
    const { updatedAt: ignored, ...patch } = changes;
    const merged = { ...course.toObject(), ...patch };
    if (['lectureHours', 'tutorialHours', 'labHours'].some(key => key in patch) && !('totalHours' in patch)) delete merged.totalHours;
    const values = validateCourse(merged);
    await prerequisites(values, id, session);
    if (values.code !== course.code) {
      // Historical snapshots retain their recorded code; live prerequisite caches follow the catalogue.
      const dependents = await Course.find({ prerequisites: course._id }).session(session);
      for (const dependent of dependents) {
        const refs = await Course.find({ _id: { $in: dependent.prerequisites } }).select('code').session(session);
        const codes = new Map(refs.map(ref => [String(ref._id), String(ref._id) === id ? values.code : ref.code]));
        dependent.prerequisiteCodes = dependent.prerequisites.map(ref => codes.get(String(ref)));
        await dependent.save({ session });
      }
    }
    const allowed = Object.fromEntries([...fields, 'prerequisiteCodes'].map(key => [key, values[key]]));
    course.set(allowed);
    await course.save({ session });
    return course.populate(populate);
  });
}
async function references(course, session) {
  const id = course._id, code = course.code;
  const checks = [
    [Course, { $or: [{ prerequisites: id }, { prerequisiteCodes: code }] }, 'course prerequisites'],
    [CourseOffering, { course: id }, 'course offerings'],
    [Schedule, { $or: [{ 'selectedCourses.course': id }, { 'selectedCourses.courseCode': code }, { 'assignedSlots.course': id }] }, 'student schedules'],
    [ScheduleTemplate, { $or: [{ courseIds: id }, { courseCodes: code }, { 'slots.course': id }] }, 'schedule templates'],
    [User, { $or: [{ 'completedCourses.course': id }, { 'completedCourses.courseCode': code }, { failedCourses: id }, { unattendedCourses: id }] }, 'academic history'],
    [ExtraHoursRequest, { $or: [{ 'requestedCourses.course': id }, { 'requestedCourses.courseCode': code }] }, 'extra-hour requests'],
    [ExitExamRequest, { course: id }, 'exit-exam requests'],
    [MandatoryRemovalRequest, { course: id }, 'removal requests'],
    [SlotChangeRequest, { course: id }, 'slot-change requests'],
    [GraduationPlan, { $or: [{ 'termsPlan.courses.course': id }, { 'termsPlan.courses.courseCode': code }] }, 'graduation plans'],
    [SwapRequest, { requesterCourseCodes: code }, 'swap requests'],
  ];
  // MongoDB transactions do not support parallel operations on a session.
  for (const [model, filter, label] of checks) if (await model.exists(filter).session(session)) throw new ApiError(409, 'This course is used by ' + label + '. Remove those references before deleting it.');
}
export async function deleteCourse(id, body = {}) {
  objectId(id);
  bodyFields(body, ['updatedAt']);
  return Course.db.transaction(async session => {
    const course = await Course.findById(id).session(session);
    if (!course) throw new ApiError(404, 'Course not found.');
    revision(body, course);
    await references(course, session);
    await Course.deleteOne({ _id: course._id }, { session });
  });
}
