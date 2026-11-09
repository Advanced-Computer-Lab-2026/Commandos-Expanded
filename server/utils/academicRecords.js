export const transcriptSeasons = ['Winter', 'Spring', 'Summer', 'First Makeup', 'Second Makeup'];

export function validAcademicYear(value) {
  return typeof value === 'string' && /^\d{4}\/\d{4}$/.test(value)
    && Number(value.slice(5)) === Number(value.slice(0, 4)) + 1;
}

export function normalizeResultSeason(value) {
  const key = String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  return ({ winter: 'Winter', spring: 'Spring', summer: 'Summer', firstmakeup: 'First Makeup',
    '1stmakeup': 'First Makeup', makeup1: 'First Makeup', secondmakeup: 'Second Makeup',
    '2ndmakeup': 'Second Makeup', makeup2: 'Second Makeup' })[key] || value || null;
}

const idOf = value => value == null ? null : String(value._id ?? value);
function resultOutcome(row) {
  if (row.outcome) return row.outcome;
  const grade = String(row.grade ?? '').trim().toUpperCase();
  const outcomes = { F: 'Failed', U: 'Unattended', I: 'Incomplete', W: 'Withdrawn' };
  if (outcomes[grade]) return outcomes[grade];
  // Missing/unknown grades must not award completed credits or clear mandatory courses.
  return /^(?:[ABCD][+-]?|P|PASS|PASSED)$/.test(grade) ? 'Passed' : null;
}

// academicResults is authoritative; completedCourses remains a compatible legacy input.
// Only identical copies are collapsed. Year and season retain distinct retake attempts.
export function academicResults(student, courses = []) {
  const byId = new Map(courses.map(course => [idOf(course), course]));
  const byCode = new Map(courses.map(course => [course.code, course]));
  const seen = new Set();
  return [...(student.academicResults ?? []), ...(student.completedCourses ?? [])].flatMap(row => {
    const course = byId.get(idOf(row.course)) || byCode.get(row.courseCode)
      || (row.course?.code ? row.course : null);
    const result = {
      courseId: idOf(course) || idOf(row.course),
      courseCode: row.courseCode || course?.code || null,
      courseName: row.courseName || course?.name || null,
      academicYear: typeof row.academicYear === 'string' ? row.academicYear.trim() : null,
      season: normalizeResultSeason(row.season), grade: row.grade ?? null,
      creditHours: row.creditHours ?? course?.creditHours ?? null, outcome: resultOutcome(row),
    };
    const key = JSON.stringify([result.courseCode || result.courseId, result.academicYear, result.season, result.grade]);
    if (seen.has(key)) return [];
    seen.add(key);
    return [result];
  });
}

export function completedResults(results) {
  return [...new Map(results.filter(row => row.outcome === 'Passed')
    .map(row => [row.courseCode || row.courseId, row])).values()];
}

export function groupTranscript(results) {
  const groups = transcriptSeasons.map(season => ({ season, courses: results.filter(row => row.season === season) }));
  const unknown = results.filter(row => !transcriptSeasons.includes(row.season));
  if (unknown.length) groups.push({ season: 'Season not recorded', courses: unknown });
  return groups;
}

// A passed course is no longer an unresolved mandatory candidate. Historical failures
// remain on the transcript. Legacy ID-only candidates survive until corrected/passed.
export function mandatoryCourseState(student, courses = []) {
  const results = academicResults(student, courses);
  const passed = new Set(results.filter(row => row.outcome === 'Passed').map(row => row.courseId).filter(Boolean));
  const failed = new Set((student.failedCourses ?? []).map(idOf).filter(Boolean));
  const unattended = new Set((student.unattendedCourses ?? []).map(idOf).filter(Boolean));
  const issues = [];
  for (const row of results) {
    if (!['Failed', 'Unattended'].includes(row.outcome)) continue;
    if (!row.courseId) {
      issues.push({ courseCode: row.courseCode, message: 'No matching course record for this result.' });
      continue;
    }
    (row.outcome === 'Failed' ? failed : unattended).add(row.courseId);
  }
  for (const courseId of passed) { failed.delete(courseId); unattended.delete(courseId); }
  return { failedCourses: [...failed], unattendedCourses: [...unattended], issues };
}
