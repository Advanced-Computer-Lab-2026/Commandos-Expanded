import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import { ApiError } from '../utils/ApiError.js';
import { objectId, bodyFields, text, enumeration, pagination, searchText, revision } from '../utils/adminValidation.js';
const dates = ['termStartDate', 'termEndDate', 'teachingStartDate', 'teachingEndDate', 'advisingDeadline', 'normalStudentSwapDeadline'];
const fields = ['name', 'academicYear', 'season', ...dates];
export function validateTerm(data) {
  const result = { ...data, name: text(data.name, 'Name'), academicYear: text(data.academicYear, 'Academic year') };
  if (!/^\d{4}\/\d{4}$/.test(result.academicYear) || Number(result.academicYear.slice(5)) !== Number(result.academicYear.slice(0, 4)) + 1) throw new ApiError(400, 'Academic year must contain consecutive years, e.g. 2026/2027.');
  enumeration(data.season, AcademicTerm.schema.path('season').enumValues, 'season');
  for (const field of dates) {
    if (typeof data[field] !== 'string' && !(data[field] instanceof Date)) throw new ApiError(400, 'Invalid ' + field + '.');
    if (typeof data[field] === 'string') {
      const datePart = data[field].slice(0, 10);
      const calendar = new Date(datePart + 'T00:00:00.000Z');
      if (!Number.isFinite(calendar.getTime()) || calendar.toISOString().slice(0, 10) !== datePart) throw new ApiError(400, 'Invalid calendar date for ' + field + '.');
    }
    result[field] = new Date(data[field]);
    if (!Number.isFinite(result[field].getTime())) throw new ApiError(400, 'Invalid ' + field + '.');
  }
  if (result.termStartDate >= result.termEndDate) throw new ApiError(400, 'Term end must be after term start.');
  if (result.teachingStartDate < result.termStartDate || result.teachingEndDate > result.termEndDate || result.teachingStartDate >= result.teachingEndDate) throw new ApiError(400, 'Teaching dates must be ordered and within the term.');
  for (const field of ['advisingDeadline', 'normalStudentSwapDeadline']) {
    const endOfTermDay = new Date(result.termEndDate);
    endOfTermDay.setUTCHours(23, 59, 59, 999);
    if (result[field] > endOfTermDay) throw new ApiError(400, 'Deadlines must not be after the end of the term.');
  }
  return result;
}
export async function listTerms(query) {
  const { page, limit } = pagination(query), filter = {};
  const search = searchText(query.search);
  if (search) filter.name = { $regex: search, $options: 'i' };
  if (query.season) filter.season = enumeration(query.season, AcademicTerm.schema.path('season').enumValues, 'season');
  const now = new Date(), today = new Date(now);
  today.setUTCHours(0, 0, 0, 0);
  if (query.academicYear) filter.academicYear = text(query.academicYear, 'Academic year');
  if (query.status) {
    enumeration(query.status, ['Current', 'Upcoming', 'Active', 'Past'], 'status');
    filter.isCurrent = query.status === 'Current' ? true : { $ne: true };
    if (query.status === 'Upcoming') filter.termStartDate = { $gt: now };
    if (query.status === 'Past') filter.termEndDate = { $lt: today };
    if (query.status === 'Active') { filter.termStartDate = { $lte: now }; filter.termEndDate = { $gte: today }; }
  }
  const [items, total, academicYears] = await Promise.all([
    AcademicTerm.find(filter).sort({ isCurrent: -1, termStartDate: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    AcademicTerm.countDocuments(filter), AcademicTerm.distinct('academicYear'),
  ]);
  return { items, total, page, limit, academicYears: academicYears.sort().reverse(), serverNow: now.toISOString() };
}
export async function getTerm(id) {
  const term = await AcademicTerm.findById(objectId(id));
  if (!term) throw new ApiError(404, 'Academic term not found.');
  return term;
}
export async function createTerm(body) { return AcademicTerm.create(validateTerm(bodyFields(body, fields))); }
export async function deleteTerm(id, body) {
  const changes = bodyFields(body, ['updatedAt']);
  return AcademicTerm.db.transaction(async session => {
    const term = await AcademicTerm.findById(objectId(id)).session(session);
    if (!term) throw new ApiError(404, 'Academic term not found.');
    revision(changes, term);
    const now = new Date();
    if (term.isCurrent || term.termStartDate <= now) throw new ApiError(409, 'Only unstarted, non-current terms can be deleted.');
    // Include every registered model that references a term, including assessment records.
    for (const Model of Object.values(AcademicTerm.db.models)) {
      const references = [];
      Model.schema.eachPath((path, schema) => { if (schema.options.ref === 'AcademicTerm') references.push({ [path]: term._id }); });
      if (references.length && await Model.exists({ $or: references }).session(session)) {
        throw new ApiError(409, 'This term has related records and cannot be deleted. Remove or reassign those records first.');
      }
    }
    const result = await AcademicTerm.deleteOne({ _id: term._id, updatedAt: term.updatedAt, isCurrent: { $ne: true }, termStartDate: { $gt: now } }, { session });
    if (!result.deletedCount) throw new ApiError(409, 'This term changed. Reload it before deleting.');
  });
}
export function assertTermEditable(term, now = new Date()) {
  const end = new Date(term?.termEndDate);
  if (!term?.termEndDate || !Number.isFinite(end.getTime())) throw new ApiError(409, 'The academic term end date is not configured.');
  // Date-only term boundaries include the entire stored UTC calendar day.
  end.setUTCHours(23, 59, 59, 999);
  if (now > end) throw new ApiError(409, 'This academic term has ended and can no longer be edited.');
}
export async function updateTerm(id, body) {
  const changes = bodyFields(body, [...fields, 'updatedAt']);
  const term = await getTerm(id);
  assertTermEditable(term);
  revision(changes, term);
  delete changes.updatedAt;
  const values = validateTerm({ ...term.toObject(), ...changes });
  const update = Object.fromEntries(fields.map(key => [key, values[key]]));
  return AcademicTerm.db.transaction(async session => {
    // Check the original persisted end date again on every transaction attempt.
    // A submitted later end date cannot reopen an ended term.
    assertTermEditable(term);
    const result = await AcademicTerm.findOneAndUpdate({ _id: term._id, updatedAt: term.updatedAt }, { $set: update }, { returnDocument: 'after', runValidators: true, session });
    if (!result) throw new ApiError(409, 'This term changed. Reload it before saving.');
    if (term.season !== result.season || term.academicYear !== result.academicYear) {
      await CourseOffering.updateMany({ term: term._id }, { $set: { season: result.season, academicYear: result.academicYear } }, { session, runValidators: true });
    }
    return result;
  });
}
export function checkDeadline(term, action, now = new Date()) {
  const field = { advising: 'advisingDeadline', swap: 'normalStudentSwapDeadline' }[action];
  if (!field) throw new ApiError(400, 'Unknown deadline action.');
  if (!term?.[field] || !Number.isFinite(new Date(term[field]).getTime())) throw new ApiError(409, 'The applicable deadline has not been configured.');
  if (now >= new Date(term[field])) throw new ApiError(409, action === 'swap' ? 'The whole-schedule swap deadline has passed.' : 'The advising deadline has passed.');
}
export async function assertTermActionAllowed(termId, action, now = new Date()) {
  const term = await getTerm(termId);
  checkDeadline(term, action, now);
  return term;
}

// Read-only availability uses the same rule as writes and the server clock.
export function deadlineAvailability(term, action, now = new Date()) {
  try { checkDeadline(term, action, now); return { allowed: true, reason: null, serverNow: now.toISOString() }; }
  catch (error) { if (error.status !== 409) throw error; return { allowed: false, reason: error.message, serverNow: now.toISOString() }; }
}
