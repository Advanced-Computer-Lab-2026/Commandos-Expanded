export const transcriptSeasons = ['Winter', 'Spring', 'Summer', 'First Makeup', 'Second Makeup'];

export function normalizeSeason(value) {
  const key = String(value || '').toLowerCase().replace(/[^a-z]/g, '');
  return ({ winter: 'Winter', spring: 'Spring', summer: 'Summer', firstmakeup: 'First Makeup', secondmakeup: 'Second Makeup' })[key] || value;
}

// Academic attempts take precedence over duplicate legacy completed-course entries.
// Year and season remain part of the identity so makeup attempts are preserved.
export function academicResults(record, catalogue = []) {
  const seen = new Set();
  return [...(record.academicResults || []), ...(record.completedCourses || [])].flatMap(row => {
    const course = row.course?.code ? row.course : catalogue.find(item =>
      String(item._id) === String(row.course) || item.code === row.courseCode);
    const courseCode = row.courseCode || course?.code || null;
    const season = normalizeSeason(row.season);
    const key = JSON.stringify([courseCode || String(row.course || row._id), row.academicYear, season, row.grade]);
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ courseCode, courseName: row.courseName || course?.name || null,
      academicYear: row.academicYear, season, grade: row.grade ?? null,
      creditHours: row.creditHours ?? course?.creditHours ?? null,
      outcome: row.outcome || ({ F: 'Failed', U: 'Unattended', I: 'Incomplete', W: 'Withdrawn' })[String(row.grade).toUpperCase()] || 'Passed' }];
  });
}
