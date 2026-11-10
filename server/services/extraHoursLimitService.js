import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import ExitExamRequest from '../models/ExitExamRequest.js';
import { academicResults } from '../utils/academicRecords.js';
import { normalizeOfferingCode as code, CORE_CURRICULUM, UNIVERSAL_OFFERING_CODES } from '../utils/offeringValidation.js';
import { referenceId as id } from '../utils/advisingRules.js';
import { creditAllowance, isProbation, standardCreditAllowance } from '../utils/creditHourRules.js';
const courseId = row => id(row.course) || id(row.courseId);

// Establish feasibility from remaining catalogue requirements, published offerings,
// prerequisite order and term budgets. Semester number alone is never evidence.
export function assessGraduationWithinYear({ student, catalogue, terms, offerings, fixedCourses, approvals = [], exitExamCourseIds = [] }) {
  if (!['CS', 'DMET'].includes(student.major) || !terms.length) return false;
  const results = academicResults(student, catalogue);
  const passed = new Set(results.filter(row => row.outcome === 'Passed').map(row => code(row.courseCode)));
  const byId = new Map(catalogue.map(course => [id(course), course]));
  const required = catalogue.filter(course => !course.isDeleted && course.faculty === student.faculty
    && [student.major, 'Both', 'None'].includes(course.major));
  let remaining = required.filter(course => !passed.has(code(course.code)));
  const known = new Set(required.map(course => code(course.code)));
  const requiredCodes = [...Object.entries(CORE_CURRICULUM).filter(([, placement]) => [student.major, 'Both'].includes(placement.major)).map(([name]) => code(name)),
    ...UNIVERSAL_OFFERING_CODES, 'CSEN102', ...(student.major === 'DMET' ? ['DMET502'] : [])];
  if (requiredCodes.some(name => !passed.has(name) && !known.has(name))) return false;
  if (!required.length || remaining.some(course => !Number.isFinite(course.creditHours) || course.creditHours <= 0)) return false;
  const fixed = new Set();
  for (const row of fixedCourses) {
    if (row.isBachelorProject) continue;
    const course = byId.get(courseId(row)) || required.find(item => code(item.code) === code(row.courseCode));
    if (!course) return false;
    fixed.add(id(course));
  }
  const unregistered = remaining.filter(course => !fixed.has(id(course)));
  if (unregistered.length === 1 && exitExamCourseIds.includes(id(unregistered[0]))
    && results.some(result => result.outcome === 'Failed' && code(result.courseCode) === code(unregistered[0].code))) {
    passed.add(code(unregistered[0].code));
    remaining = remaining.filter(course => id(course) !== id(unregistered[0]));
  }
  const limits = terms.map((term, index) => index === 0 ? 34 : Math.min(34, standardCreditAllowance(student)
    + approvals.filter(request => id(request.term) === id(term)).reduce((sum, request) => sum + request.totalRequestedHours, 0)));
  const budget = limits.map(value => Math.round(value * 1000));
  if (remaining.reduce((sum, course) => sum + Math.round(course.creditHours * 1000), 0) > budget.reduce((a, b) => a + b, 0)) return false;
  const byCode = new Map(remaining.map(course => [code(course.code), course]));
  const dependencies = course => [...new Set([...(course.prerequisiteCodes || []).map(code),
    ...(course.prerequisites || []).map(ref => code(byId.get(id(ref))?.code) || `unresolved:${id(ref)}`)].filter(Boolean))];
  const ordered = [], visiting = new Set(), visited = new Set();
  function visit(course) {
    const key = code(course.code);
    if (visiting.has(key)) return false;
    if (visited.has(key)) return true;
    visiting.add(key);
    for (const dependency of dependencies(course)) {
      if (passed.has(dependency)) continue;
      if (!byCode.has(dependency) || !visit(byCode.get(dependency))) return false;
    }
    visiting.delete(key); visited.add(key); ordered.push(course); return true;
  }
  for (const course of [...remaining].sort((a, b) => b.creditHours - a.creditHours)) if (!visit(course)) return false;
  const options = ordered.map(course => terms.flatMap((term, index) => {
    if (fixed.has(id(course)) && index !== 0) return [];
    const offeredInSeason = course.offeringSeason === term.season || course.offeringSeason === 'All'
      || (course.offeringSeason === 'Both' && term.season !== 'Summer');
    return offeredInSeason && offerings.some(offering => id(offering.course) === id(course) && id(offering.term) === id(term)
      && offering.isPublished && offering.eligibleMajorGroups?.some(group => [student.major, 'Both'].includes(group.major))) ? [index] : [];
  }));
  if (options.some(indices => !indices.length)) return false;
  const placements = new Map(), used = terms.map(() => 0), failed = new Set();
  const frontier = ordered.map((_, index) => new Set(ordered.slice(index).flatMap(dependencies)));
  function place(index) {
    if (index === ordered.length) return true;
    const key = `${index}:${used.join(',')}:${[...placements].filter(([name]) => frontier[index].has(name)).map(([name, term]) => `${name}=${term}`).join(',')}`;
    if (failed.has(key)) return false;
    const course = ordered[index], hours = Math.round(course.creditHours * 1000);
    for (const termIndex of options[index]) {
      if (used[termIndex] + hours > budget[termIndex] || dependencies(course).some(dependency => !passed.has(dependency)
        && (placements.get(dependency) === undefined || placements.get(dependency) >= termIndex))) continue;
      used[termIndex] += hours; placements.set(code(course.code), termIndex);
      if (place(index + 1)) return true;
      used[termIndex] -= hours; placements.delete(code(course.code));
    }
    failed.add(key); return false;
  }
  return place(0);
}

export async function currentHourPolicy({ student, term, selectedCourses, catalogue, session = null }) {
  const standardAllowance = standardCreditAllowance(student);
  if (isProbation(student)) return { maxAllowed: creditAllowance(student), standardAllowance, graduatingWithinYear: false };
  const boundary = new Date(term.termStartDate); boundary.setUTCFullYear(boundary.getUTCFullYear() + 1);
  const terms = await AcademicTerm.find({ termStartDate: { $gte: term.termStartDate }, termEndDate: { $lte: boundary } })
    .sort({ termStartDate: 1, _id: 1 }).limit(3).session(session).lean();
  const offerings = await CourseOffering.find({ term: { $in: terms.map(row => row._id) }, isPublished: true }).session(session).lean();
  const approvals = await ExtraHoursRequest.find({ student: student._id, term: { $in: terms.map(row => row._id) }, coordinatorDecision: 'Approved',
    isHoursActivated: true, settlementStatus: { $in: ['Paid', 'Deferred to Next Installment'] } }).session(session).lean();
  const exams = await ExitExamRequest.find({ student: student._id, status: 'Approved' }).select('course').session(session).lean();
  catalogue ??= await Course.find({}).session(session).lean();
  const graduatingWithinYear = terms.length > 0 && id(terms[0]) === id(term)
    && assessGraduationWithinYear({ student, catalogue, terms, offerings, fixedCourses: selectedCourses, approvals, exitExamCourseIds: exams.map(exam => id(exam.course)) });
  return { standardAllowance, graduatingWithinYear, maxAllowed: graduatingWithinYear ? 34 : Math.min(34, standardAllowance + 3),
    references: { courses: catalogue.map(id), offerings: offerings.map(id), terms: terms.map(id), approvals: approvals.map(id), exams: exams.map(id) } };
}

export async function lockHourPolicy(policy, session) {
  if (!session || !policy?.graduatingWithinYear) return;
  // A larger budget depends on this feasibility evidence. Concurrent edits to
  // that evidence must retry the transaction and recompute the limit.
  for (const [model, key] of [[Course, 'courses'], [CourseOffering, 'offerings'], [AcademicTerm, 'terms'], [ExtraHoursRequest, 'approvals'], [ExitExamRequest, 'exams']]) {
    await model.updateMany({ _id: { $in: policy.references[key] } }, { $inc: { __v: 1 } }, { session, timestamps: false });
  }
}
