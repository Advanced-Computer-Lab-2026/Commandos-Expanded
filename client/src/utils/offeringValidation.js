// CS is the persisted name for MET/CSEN in scheduling records.
export const CATALOGUE_ELIGIBILITY_ERROR = 'Selected major and semester do not match the course catalogue requirements.';
export const UNIVERSAL_OFFERING_CODES = ['EDPT201', 'ENGD301', 'AS102', 'SM101', 'CPS402', 'RPW401', 'DE101', 'DE202', 'DE303', 'DE404'];
export const normalizeOfferingCode = code => String(code || '').replace(/\s+/g, '').toUpperCase();
export function normalizeOfferingMajor(major) {
  if (typeof major !== 'string') return major;
  const value = major.trim().toUpperCase();
  if (['CS', 'CSEN', 'MET', 'MET/CSEN', 'MET/CS'].includes(value)) return 'CS';
  if (['DMET', 'MET/DMET'].includes(value)) return 'DMET';
  if (['BOTH', 'CSEN/DMET'].includes(value)) return 'Both';
  return major;
}

// Named curriculum courses use the curriculum sheet rather than code-prefix guesses.
const curriculumRows = [
  [1, 'Both', 'MATH103 CHEMP102 CHEMt102 PHYS101'],
  [2, 'Both', 'MATH203 PHYS202 CSEN202 ELCT201'],
  [3, 'Both', 'MATH301 PHYSP301 PHYSt301 ELCT301 CSEN301'],
  [4, 'Both', 'MATH401 CSEN403 CSIS402 CSEN401 ELCT401 COMM401'],
  [5, 'Both', 'MATH501 DMET501 CSEN501 CSEN503 CSEN605'],
  [5, 'CS', 'CSEN502'],
  [6, 'Both', 'CSEN601 CSEN602 MNGT601 DMET602'],
  [6, 'CS', 'CSEN603 CSEN604'],
  [6, 'DMET', 'DMET601 DMET603'],
  [7, 'Both', 'CSEN701'],
  [7, 'CS', 'CSEN702 CSEN703 CSEN704'],
  [7, 'DMET', 'DMET702 DMET703 DMET704 DMET706'],
  [9, 'Both', 'DMET901'],
  [9, 'CS', 'CSEN901 CSEN903'],
  [9, 'DMET', 'DMET902 DMET904'],
  [10, 'Both', 'HUMA1001'],
  [10, 'CS', 'CSEN1001 CSEN1002 CSEN1003'],
  [10, 'DMET', 'DMET1001 DMET1002 DMET1003'],
];
export const CORE_CURRICULUM = Object.freeze(Object.fromEntries(curriculumRows.flatMap(([semester, major, codes]) => codes.split(' ').map(code => [normalizeOfferingCode(code), Object.freeze({ semester, major })]))));

function inputGroups(input, season, groups) {
  // Retain the previous positional interface for existing consumers.
  if (season !== undefined || groups !== undefined) return { course: input, term: season, groups };
  const { course, term, selectedSemesters, selectedMajors, eligibleMajorGroups } = input || {};
  if (eligibleMajorGroups !== undefined) return { course, term, groups: eligibleMajorGroups };
  if (!Array.isArray(selectedSemesters) || !selectedSemesters.length) return { course, term, groups: [] };
  // Validate semesters before majors, including when no major has been selected.
  const majors = Array.isArray(selectedMajors) && selectedMajors.length ? selectedMajors : [undefined];
  return { course, term, groups: selectedSemesters.flatMap(semester => majors.map(major => ({ semester, major }))) };
}
const failure = (message, fields) => ({ message, fields });
export function offeringEligibilityFeedback(input, season, selectedGroups) {
  const { course, term, groups } = inputGroups(input, season, selectedGroups);
  const termSeason = typeof term === 'string' ? term : term?.season;
  if (!Array.isArray(groups) || !groups.length) return failure('Add at least one eligible major and semester group.', ['majors', 'semesters']);
  // Parity takes precedence over major and catalogue errors for every selected group.
  for (const group of groups) {
    if (!group || !['number', 'string'].includes(typeof group.semester) || !Number.isInteger(Number(group.semester)) || Number(group.semester) < 1 || Number(group.semester) > 10) return failure('Semester must be an integer from 1 to 10.', ['semesters']);
    if (termSeason === 'Winter' && Number(group.semester) % 2 === 0) return failure('Winter term offerings can only be assigned to odd-numbered semesters.', ['term', 'semesters']);
    if (termSeason === 'Spring' && Number(group.semester) % 2 !== 0) return failure('Spring term offerings can only be assigned to even-numbered semesters.', ['term', 'semesters']);
  }
  if (!course) return failure('Select a catalogue course.', ['course']);
  if (!['Winter', 'Spring', 'Summer'].includes(termSeason)) return failure('Select an academic term.', ['term']);
  if (groups.some(group => !['CS', 'DMET', 'Both'].includes(normalizeOfferingMajor(group.major)))) return failure(CATALOGUE_ELIGIBILITY_ERROR, ['majors']);
  const bySemester = new Map();
  for (const group of groups) {
    const semester = Number(group.semester), major = normalizeOfferingMajor(group.major);
    if (!bySemester.has(semester)) bySemester.set(semester, new Set());
    for (const selected of major === 'Both' ? ['CS', 'DMET'] : [major]) bySemester.get(semester).add(selected);
  }
  const code = normalizeOfferingCode(course.code);
  const seminar = course.courseType === 'seminar' || code === 'SEMINAR' || /\bseminar\b/i.test(course.name || '');
  const elective = course.courseType === 'elective';
  const catalogueFailure = () => failure(CATALOGUE_ELIGIBILITY_ERROR, ['majors', 'semesters']);
  if (elective || seminar) {
    const semester = seminar ? 10 : Number(course.recommendedSemester);
    if (![9, 10].includes(semester) || termSeason !== (semester === 9 ? 'Winter' : 'Spring') || [...bySemester.keys()].some(value => value !== semester)) return catalogueFailure();
    // Legacy catalogue records express facultyMajor through their major field.
    // An explicit facultyMajor always takes precedence; unknown designations fail closed.
    const major = normalizeOfferingMajor(course.facultyMajor ?? course.major);
    if (!['CS', 'DMET', 'Both'].includes(major)) return catalogueFailure();
    if (major !== 'Both' && [...bySemester.values()].some(majors => [...majors].some(value => value !== major))) return catalogueFailure();
  } else if (UNIVERSAL_OFFERING_CODES.includes(code) || code === 'CSEN102') {
    if (code === 'CSEN102' && [...bySemester.keys()].some(semester => !((termSeason === 'Winter' && semester === 1) || (termSeason === 'Spring' && semester % 2 === 0)))) return failure('CSEN102 can only be offered in semester 1 during Winter or even-numbered semesters during Spring.', ['term', 'semesters']);
    if ([...bySemester.values()].some(majors => !majors.has('CS') || !majors.has('DMET'))) return failure('This course must be eligible for both majors (MET and DMET) in every selected semester.', ['majors']);
  } else if (code === 'DMET502') {
    for (const [semester, majors] of bySemester) {
      if ([...majors].some(major => semester !== (major === 'DMET' ? 5 : 7))) return catalogueFailure();
    }
  } else {
    const placement = CORE_CURRICULUM[code] || { semester: Number(course.recommendedSemester), major: normalizeOfferingMajor(course.major) };
    if (!['CS', 'DMET', 'Both'].includes(placement.major)) return catalogueFailure();
    for (const [semester, majors] of bySemester) {
      if (semester !== placement.semester) return catalogueFailure();
      if (placement.major === 'Both' ? !majors.has('CS') || !majors.has('DMET') : majors.size !== 1 || !majors.has(placement.major)) return catalogueFailure();
    }
  }
  return { message: '', fields: [] };
}
export function offeringEligibilityError(course, season, groups) {
  return offeringEligibilityFeedback(course, season, groups).message;
}
// Object selections form a cross product: each selected major must be eligible in
// every selected semester. eligibleMajorGroups preserves explicitly paired cohorts.
export function validateOfferingEligibility(input, season, groups) {
  const feedback = offeringEligibilityFeedback(input, season, groups);
  if (feedback.message) {
    const error = new Error(feedback.message);
    error.status = 400;
    error.fields = feedback.fields;
    throw error;
  }
  return inputGroups(input, season, groups).groups.map(group => ({ major: normalizeOfferingMajor(group.major), semester: Number(group.semester) }));
}
export function defaultOfferingGroups(course) {
  const code = normalizeOfferingCode(course?.code);
  if (course?.courseType !== 'elective' && code === 'DMET502') return [{ major: 'DMET', semester: 5 }, { major: 'CS', semester: 7 }];
  const placement = course?.courseType !== 'elective' ? CORE_CURRICULUM[code] : undefined;
  const universal = course?.courseType !== 'elective' && (code === 'CSEN102' || UNIVERSAL_OFFERING_CODES.includes(code));
  const seminar = course?.courseType === 'seminar' || code === 'SEMINAR' || /\bseminar\b/i.test(course?.name || '');
  return [{ major: universal ? 'Both' : placement?.major || normalizeOfferingMajor(course?.facultyMajor ?? course?.major), semester: seminar ? 10 : placement?.semester || course?.recommendedSemester }];
}
export const offeringMajorLabel = major => normalizeOfferingMajor(major) === 'CS' ? 'MET/CSEN' : normalizeOfferingMajor(major) === 'Both' ? 'MET/CSEN and DMET' : major;

// A slot may target a subset of the course/offering's eligible majors.
export function offeringSlotMajorError(major, course, groups = []) {
  const selected = normalizeOfferingMajor(major);
  if (!['CS', 'DMET', 'Both'].includes(selected)) return 'Select MET/CSEN, DMET or Both as the major for every slot.';
  const expand = major => normalizeOfferingMajor(major) === 'Both' ? ['CS', 'DMET'] : [normalizeOfferingMajor(major)];
  const chosen = expand(selected);
  if (course) {
    const catalogue = new Set(defaultOfferingGroups(course).flatMap(group => expand(group.major)));
    if (chosen.some(value => !catalogue.has(value))) return 'Slot major does not match the course catalogue requirements.';
  }
  const eligible = new Set(groups.flatMap(group => expand(group.major)));
  if (groups.length && chosen.some(value => !eligible.has(value))) return 'Slot major must belong to the offering’s eligible majors.';
  return '';
}
export const allowedSlotMajors = (course, groups = []) => ['CS', 'DMET', 'Both'].filter(major => !offeringSlotMajorError(major, course, groups));
export function offeringSlotDetailsError(slot, course, groups = [], allowInheritedMajor = false) {
  const majorError = allowInheritedMajor && !slot.major ? '' : offeringSlotMajorError(slot.major, course, groups);
  if (majorError) return majorError;
  if (!['lecture', 'tutorial', 'lab'].includes(slot.componentType) || !(course?.[slot.componentType + 'Hours'] > 0)) return 'This course has zero hours for the selected component.';
  if (typeof slot.groupNumber !== 'string' || !slot.groupNumber.trim()) return 'Enter a group number.';
  if (!['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].includes(slot.day)) return 'Select a valid day.';
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!time.test(slot.startTime) || !time.test(slot.endTime) || slot.startTime >= slot.endTime) return 'Slot end time must be after its start time, using valid times.';
  if (typeof slot.room !== 'string' || !slot.room.trim()) return 'Enter a room.';
  if (!Number.isInteger(slot.maxCapacity) || slot.maxCapacity < Math.max(1, slot.assignedStudentCount || 0)) return 'Maximum capacity must be a positive whole number and cannot be below assigned students.';
  return '';
}
