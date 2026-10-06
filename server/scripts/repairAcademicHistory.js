import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import User from '../models/User.js';
import Course from '../models/Course.js';
import { academicResults, completedResults, mandatoryCourseState, validAcademicYear, transcriptSeasons } from '../utils/academicRecords.js';

const fields = ['academicResults', 'completedCourses', 'failedCourses', 'unattendedCourses'];
const snapshot = student => Object.fromEntries(fields.map(field => [field, student[field] ?? []]));
const same = (a, b) => mongoose.mongo.BSON.EJSON.stringify(a) === mongoose.mongo.BSON.EJSON.stringify(b);

function demoResults(student, courses, academicYear) {
  // These are the reserved fictional users from seedScenarios, never real student accounts.
  if (!/^dev\./.test(student.email ?? '') || !/^99-900(?:1[3-9]|2[0-4]|2[7-9])$/.test(student.studentId ?? '')) return null;
  const available = courses.filter(course => course.faculty === 'MET' && [student.major, 'Both', 'None'].includes(course.major)
    && course.recommendedSemester && course.recommendedSemester < student.currentSemester)
    .sort((a, b) => a.recommendedSemester - b.recommendedSemester || a.code.localeCompare(b.code));
  if (available.length < 4) return null;
  const attempt = (index, season, grade, outcome) => ({ course: available[index]._id,
    courseCode: available[index].code, courseName: available[index].name,
    creditHours: available[index].creditHours, academicYear, season, grade, outcome });
  return [attempt(0, 'Winter', 'A', 'Passed'), attempt(1, 'Spring', 'F', 'Failed'),
    attempt(2, 'Summer', 'U', 'Unattended'), attempt(1, 'First Makeup', 'C', 'Passed'),
    attempt(3, 'Winter', 'F', 'Failed'), attempt(3, 'Second Makeup', 'F', 'Failed')];
}

export function planAcademicRepair(student, courses, { demo = false, academicYear = '2025/2026' } = {}) {
  const before = snapshot(student);
  const source = { ...student, ...before };
  let demoAdded = false;
  if (demo && fields.every(field => before[field].length === 0)) {
    const rows = demoResults(student, courses, academicYear);
    if (rows) { source.academicResults = rows; demoAdded = true; }
  }
  const results = academicResults(source, courses);
  const state = mandatoryCourseState(source, courses);
  const byId = new Map(courses.map(course => [String(course._id), course]));
  const issues = [...state.issues];
  for (const id of [...state.failedCourses, ...state.unattendedCourses]) {
    if (!mongoose.isValidObjectId(id) || !byId.has(id)) issues.push({ courseId: id, message: 'Mandatory reference has no matching course.' });
  }
  const valid = row => typeof row.courseCode === 'string' && row.courseCode && typeof row.grade === 'string' && row.grade
    && ['Passed', 'Failed', 'Incomplete', 'Withdrawn', 'Unattended'].includes(row.outcome) && validAcademicYear(row.academicYear)
    && transcriptSeasons.includes(row.season) && Number.isFinite(row.creditHours) && row.creditHours >= 0;
  const existing = academicResults({ academicResults: source.academicResults }, courses);
  const key = row => JSON.stringify([row.courseCode || row.courseId, row.academicYear, row.season, row.grade]);
  const seen = new Set(existing.map(key));
  const repaired = (source.academicResults ?? []).map(row => {
    const normalized = academicResults({ academicResults: [row] }, courses)[0];
    // Invalid historic metadata stays intact for explicit correction, without invented dates.
    return normalized && valid(normalized) ? { ...row, season: normalized.season,
      ...(normalized.courseId && byId.has(normalized.courseId) ? { course: byId.get(normalized.courseId)._id } : {}) } : row;
  });
  for (const row of results) {
    if (!valid(row)) {
      issues.push({ courseCode: row.courseCode, message: 'Result has missing or invalid year, season, grade, credits or outcome; original retained.' });
      continue;
    }
    if (seen.has(key(row))) continue;
    repaired.push({ course: byId.get(row.courseId)?._id, courseCode: row.courseCode, courseName: row.courseName,
      grade: row.grade, creditHours: row.creditHours, academicYear: row.academicYear, season: row.season, outcome: row.outcome });
    seen.add(key(row));
  }
  const after = { ...before, academicResults: repaired,
    failedCourses: state.failedCourses.map(id => byId.get(id)?._id ?? id),
    unattendedCourses: state.unattendedCourses.map(id => byId.get(id)?._id ?? id) };
  if (demoAdded) after.completedCourses = completedResults(results).map(row => ({
    course: byId.get(row.courseId)._id, courseCode: row.courseCode, grade: row.grade,
    creditHours: row.creditHours, academicYear: row.academicYear, season: row.season,
  }));
  const changes = Object.fromEntries(fields.filter(field => !same(before[field], after[field])).map(field => [field, after[field]]));
  const blocked = issues.some(issue => issue.courseId || issue.message === 'No matching course record for this result.');
  return { id: student._id, studentId: student.studentId, before, changes, issues, blocked, demoAdded };
}

export async function repairAcademicHistory({ apply = false, backupPath, demo = false, academicYear } = {}) {
  if (apply && !backupPath) throw new Error('--backup=PATH is required when applying the repair.');
  const [students, courses] = await Promise.all([
    User.find({ role: 'Advising Student' }).select(`studentId email major currentSemester ${fields.join(' ')}`).lean(),
    Course.find().select('code name creditHours faculty major recommendedSemester').lean(),
  ]);
  const plans = students.map(student => planAcademicRepair(student, courses, { demo, academicYear }));
  const actionable = plans.filter(plan => Object.keys(plan.changes).length && !plan.blocked);
  if (apply) {
    // Save complete field snapshots before any write. EJSON preserves MongoDB types.
    await writeFile(backupPath, mongoose.mongo.BSON.EJSON.stringify({ database: mongoose.connection.name,
      createdAt: new Date(), records: actionable.map(({ id, before }) => ({ id, before })) }, null, 2), { flag: 'wx' });
    for (const plan of actionable) {
      const filter = { _id: plan.id, role: 'Advising Student', $and: fields.map(field => ({ $or: [
        { [field]: { $eq: plan.before[field] } }, ...(plan.before[field].length ? [] : [{ [field]: { $exists: false } }]),
      ] })) };
      // Compare all original fields atomically: a concurrent grade change is never overwritten.
      const result = await User.updateOne(filter, { $set: plan.changes }, { runValidators: true });
      if (!result.matchedCount) throw new Error(`Academic records changed during repair for ${plan.studentId}; rerun the preview.`);
    }
  }
  return { mode: apply ? 'apply' : 'preview', students: students.length, changes: actionable.length,
    demoStudents: actionable.filter(plan => plan.demoAdded).length,
    records: plans.map(({ studentId, changes, issues, blocked, demoAdded }) => ({
      studentId, changedFields: Object.keys(changes), issues, blocked, demoAdded,
    })) };
}

async function main() {
  dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
  mongoose.set('autoCreate', false); mongoose.set('autoIndex', false);
  const apply = process.argv.includes('--apply');
  const demo = process.argv.includes('--demo');
  const backupPath = process.argv.find(arg => arg.startsWith('--backup='))?.slice(9);
  const now = new Date(), startYear = now.getUTCFullYear() - (now.getUTCMonth() < 8 ? 2 : 1);
  try {
    if (process.env.NODE_ENV === 'production') throw new Error('This development repair is disabled in production.');
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');
    await mongoose.connect(process.env.MONGO_URI, { autoCreate: false, autoIndex: false, serverSelectionTimeoutMS: 10000, connectTimeoutMS: 10000 });
    if (mongoose.connection.name !== 'test') throw new Error('This development repair only targets the test database.');
    console.log(JSON.stringify(await repairAcademicHistory({ apply, backupPath, demo, academicYear: `${startYear}/${startYear + 1}` }), null, 2));
  } catch (error) {
    // Connection errors can include credentials/hosts. Only emit safe local validation messages.
    console.error(error.constructor === Error ? error.message : `Repair failed: ${error.name}`);
    process.exitCode = 1;
  } finally { await mongoose.disconnect(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
