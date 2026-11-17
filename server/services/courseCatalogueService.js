import { normalizeOfferingMajor } from '../utils/offeringValidation.js';
import Course from '../models/Course.js';
import csv from 'csv-parser';
import { Readable } from 'stream';
import { ApiError } from '../utils/ApiError.js';
import { objectId, bodyFields, text, enumeration, number, pagination, searchText, revision } from '../utils/adminValidation.js';
import { courseReferences } from './courseReferenceService.js';

const fields = ['code', 'name', 'creditHours', 'lectureHours', 'tutorialHours', 'labHours', 'totalHours', 'courseType', 'faculty', 'facultyMajor', 'major', 'recommendedSemester', 'offeringSeason', 'prerequisites'];
const populate = { path: 'prerequisites', select: 'code name' };
export function validateCourse(data) {
  const result = { ...data, code: text(data.code, 'Code').toUpperCase(), name: text(data.name, 'Name'), faculty: text(data.faculty ?? 'MET', 'Faculty'), major: normalizeOfferingMajor(data.facultyMajor ?? data.major ?? 'Both') };
  if (data.facultyMajor !== undefined) {
    result.facultyMajor = text(data.facultyMajor, 'Faculty/major').toUpperCase();
    enumeration(result.facultyMajor, Course.schema.path('facultyMajor').enumValues, 'facultyMajor');
    if (data.major !== undefined && normalizeOfferingMajor(data.major) !== result.major) throw new ApiError(400, 'Major must match the faculty/major designation.');
  }
  for (const field of ['courseType', 'major', 'offeringSeason']) enumeration(result[field], Course.schema.path(field).enumValues, field);
  number(result.creditHours, 'Credit hours', 0.5);
  for (const field of ['lectureHours', 'tutorialHours', 'labHours']) result[field] = number(data[field] ?? 0, field);
  result.totalHours = result.lectureHours + result.tutorialHours + result.labHours;
  if (result.creditHours !== result.totalHours) throw new ApiError(400, 'Credit hours must equal the sum of lecture, tutorial and lab hours.');
  if (data.totalHours !== undefined && data.totalHours !== result.totalHours) throw new ApiError(400, 'Total hours must equal lecture, tutorial and lab hours.');
  number(result.recommendedSemester, 'Recommended semester', 1, true);
  if (result.recommendedSemester > 10) throw new ApiError(400, 'Recommended semester must be between 1 and 10.');
  if (!Array.isArray(data.prerequisites ?? [])) throw new ApiError(400, 'Prerequisites must be an array of course IDs.');
  result.prerequisites = (data.prerequisites ?? []).map(id => objectId(String(id)));
  if (new Set(result.prerequisites.map(String)).size !== result.prerequisites.length) throw new ApiError(400, 'Duplicate prerequisites are not allowed.');
  return result;
}
export async function listCourses(query) {
  const { page, limit } = pagination(query), filter = { isDeleted: { $ne: true } };
  const search = searchText(query.search);
  if (search) filter.$or = ['code', 'name'].map(key => ({ [key]: { $regex: search, $options: 'i' } }));
  for (const key of ['courseType', 'major', 'offeringSeason']) if (query[key]) filter[key] = enumeration(query[key], Course.schema.path(key).enumValues, key);
  if (query.semester !== undefined && query.semester !== '') {
    if (typeof query.semester !== 'string' || !/^(?:[1-9]|10)$/.test(query.semester)) throw new ApiError(400, 'Invalid semester. Choose a semester from 1 to 10.');
    filter.recommendedSemester = Number(query.semester);
  }
  const [items, total] = await Promise.all([Course.find(filter).populate(populate).sort({ code: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(), Course.countDocuments(filter)]);
  return { items, total, page, limit };
}
export async function getCourse(id) {
  const course = await Course.findById(objectId(id)).populate(populate);
  if (!course || course.isDeleted) throw new ApiError(404, 'Course not found.');
  return course;
}
async function prerequisites(values, id, session, previous = []) {
  const all = await Course.find().select('_id code prerequisites isDeleted').session(session).lean();
  const map = new Map(all.map(c => [String(c._id), c]));
  for (const ref of values.prerequisites) {
    const selected = map.get(String(ref));
    if (!selected || (selected.isDeleted && !previous.some(value => String(value) === String(ref)))) throw new ApiError(400, 'A selected prerequisite is no longer available in the catalogue.');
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
    if (!course || course.isDeleted) throw new ApiError(404, 'Course not found.');
    revision(changes, course);
    const { updatedAt: ignored, ...patch } = changes;
    const merged = { ...course.toObject(), ...patch };
    if (['lectureHours', 'tutorialHours', 'labHours'].some(key => key in patch) && !('totalHours' in patch)) delete merged.totalHours;
    const values = validateCourse(merged);
    await prerequisites(values, id, session, course.prerequisites);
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
export async function deleteCourse(id, body = {}) {
  objectId(id);
  bodyFields(body, ['updatedAt']);
  return Course.db.transaction(async session => {
    const course = await Course.findById(id).session(session);
    if (!course) throw new ApiError(404, 'Course not found.');
    revision(body, course);
    const references = await courseReferences(course, session);
    if (references.length) throw new ApiError(409,
      `Cannot delete ${course.code}: it is referenced by ${references.join(', ')}. Remove those references first, then try again.`, references);
    await Course.deleteOne({ _id: course._id }).session(session);
  });
}

export async function importCourses(fileBuffer, { preview = false } = {}) {
  const rows = await new Promise((resolve, reject) => {
    const results = [];
    Readable.from(fileBuffer)
      .pipe(csv({
        strict: true,
        mapHeaders: ({ header }) => header.trim().toLowerCase().replace(/[^a-z0-9]/g, '')
      }))
      .on('data', data => results.push(data))
      .on('end', () => resolve(results))
      .on('error', error => reject(new ApiError(400, 'Invalid CSV: ' + error.message)));
  });

  if (!rows.length) throw new ApiError(400, 'CSV file is empty.');
  const errors = [];
  const seenCodesInCsv = new Set();
  const parsedCourses = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const rowNum = i + 2;
    try {
      if (!r.code && !r.coursecode) throw new Error('Course code is required.');
      const rawCode = String(r.code || r.coursecode).trim();
      if (seenCodesInCsv.has(rawCode.toUpperCase())) throw new Error(`Duplicate course code '${rawCode}' found in the CSV file.`);
      seenCodesInCsv.add(rawCode.toUpperCase());
      
      const data = {
        code: String(r.code || r.coursecode).trim(),
        name: r.name,
        creditHours: r.credithours ? Number(r.credithours) : undefined,
        courseType: r.coursetype,
        faculty: r.faculty || 'MET',
        major: normalizeOfferingMajor(r.facultymajor || r.major || 'Both'),
        ...(r.facultymajor ? { facultyMajor: r.facultymajor.trim().toUpperCase() } : {}),
        recommendedSemester: r.recommendedsemester ? Number(r.recommendedsemester) : undefined,
        offeringSeason: r.offeringseason,
        prerequisites: (r.prerequisites || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean)
      };
      
      data.lectureHours = data.creditHours;
      data.tutorialHours = 0;
      data.labHours = 0;
      data.totalHours = data.creditHours;

      parsedCourses.push({ rowNum, data });
    } catch (e) {
      errors.push(`Row ${rowNum}: ${e.message}`);
    }
  }

  if (errors.length) throw new ApiError(400, 'Validation failed', errors);

  return Course.db.transaction(async session => {
    // Transaction retries must start from the original parsed prerequisite codes.
    const attemptCourses = structuredClone(parsedCourses);
    const attemptErrors = [];
    const allDbCourses = await Course.find().session(session).lean();
    const dbCodeMap = new Map(allDbCourses.map(c => [c.code, c._id]));
    const dbCoursesByCode = new Map(allDbCourses.map(c => [c.code, c]));
    const deletedCodes = new Set(allDbCourses.filter(course => course.isDeleted).map(course => course.code));
    
    for (const { rowNum, data } of attemptCourses) {
      if (deletedCodes.has(data.code.toUpperCase())) attemptErrors.push(`Row ${rowNum}: Course ${data.code} has been deleted and cannot be updated by CSV.`);
    }
    if (attemptErrors.length) throw new ApiError(400, 'Validation failed', attemptErrors);
    const newObjectIds = new Map();
    for (const { data } of attemptCourses) {
      const code = data.code.toUpperCase();
      if (!dbCodeMap.has(code) && !newObjectIds.has(code)) {
        newObjectIds.set(code, new Course()._id);
      }
    }
    
    const getId = code => dbCodeMap.get(code) || newObjectIds.get(code);

    for (const { rowNum, data } of attemptCourses) {
      const existing = dbCoursesByCode.get(data.code.toUpperCase());
      const refs = [];
      for (const pCode of data.prerequisites) {
        if (pCode === data.code.toUpperCase()) {
          attemptErrors.push(`Row ${rowNum}: Course cannot be a prerequisite of itself.`);
        } else {
          const pId = getId(pCode);
          const retainedPrerequisite = existing?.prerequisites?.some(ref => String(ref) === String(pId));
          if (!pId || (deletedCodes.has(pCode) && !retainedPrerequisite)) {
            attemptErrors.push(`Row ${rowNum}: Prerequisite ${pCode} not found.`);
          } else {
            refs.push(pId);
          }
        }
      }
      data.prerequisites = refs;
    }

    if (attemptErrors.length) throw new ApiError(400, 'Validation failed', attemptErrors);

    const finalValues = [];
    for (const { rowNum, data } of attemptCourses) {
      try {
        const existing = dbCoursesByCode.get(data.code.toUpperCase());
        // CSV has no hour breakdown: keep the existing distribution when credits are unchanged.
        if (existing && existing.creditHours === data.creditHours) {
          for (const field of ['lectureHours', 'tutorialHours', 'labHours']) data[field] = existing[field] ?? 0;
        }
        if (!data.facultyMajor && existing?.facultyMajor && normalizeOfferingMajor(existing.facultyMajor) === data.major) {
          data.facultyMajor = existing.facultyMajor;
        }
        const validated = validateCourse(data);
        const _id = getId(validated.code);
        finalValues.push({ ...validated, _id, rowNum });
      } catch (e) {
        attemptErrors.push(`Row ${rowNum}: ${e.message}`);
      }
    }
    
    if (attemptErrors.length) throw new ApiError(400, 'Validation failed', attemptErrors);

    const courseMap = new Map(allDbCourses.map(c => [String(c._id), c]));
    for (const c of finalValues) courseMap.set(String(c._id), c);
    
    for (const data of finalValues) {
      const pending = [...data.prerequisites.map(String)];
      const seen = new Set();
      try {
        while (pending.length) {
          const current = pending.pop();
          if (current === String(data._id)) throw new Error('Circular dependency detected.');
          if (seen.has(current)) continue;
          seen.add(current);
          const prereqs = courseMap.get(current)?.prerequisites || [];
          pending.push(...prereqs.map(String));
        }
        data.prerequisiteCodes = data.prerequisites.map(ref => courseMap.get(String(ref)).code);
      } catch (e) {
        attemptErrors.push(`Row ${data.rowNum}: ${e.message}`);
      }
    }
    
    if (attemptErrors.length) throw new ApiError(400, 'Validation failed', attemptErrors);

    const updated = finalValues.filter(course => dbCodeMap.has(course.code)).length;
    const created = finalValues.length - updated;
    if (preview) return {
      count: finalValues.length, created, updated,
      items: finalValues.map(({ _id, prerequisites, ...course }) => ({ ...course, action: dbCodeMap.has(course.code) ? 'update' : 'create' }))
    };
    const allPrereqs = finalValues.flatMap(c => c.prerequisites);
    if (allPrereqs.length) {
      await Course.updateMany({ _id: { $in: allPrereqs } }, { $inc: { __v: 1 } }, { session, timestamps: false });
    }

    for (const data of finalValues) {
      const { rowNum, ...doc } = data;
      if (dbCodeMap.has(doc.code)) {
        const course = await Course.findById(doc._id).session(session);
        course.set(Object.fromEntries([...fields, 'prerequisiteCodes'].map(key => [key, doc[key]])));
        await course.save({ session });
      } else {
        await Course.create([doc], { session });
      }
    }
    return { success: true, count: finalValues.length, created, updated };
  });
}
