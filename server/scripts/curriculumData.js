import { readFile } from 'node:fs/promises';

// Source: MET and DMET Curriculum sheet in the supplied requirements workbook.
export async function readCurriculum() {
  const rows = JSON.parse(await readFile(new URL('./curriculum-source.json', import.meta.url), 'utf8'));
  const courses = new Map();
  const placeholders = [];
  let semester = 1, major = 'Both';
  for (const { row, cells: c } of rows) {
    const heading = (c.A || '').match(/^(\d+)(?:st|nd|rd|th) Semester/i);
    if (heading) { semester = Number(heading[1]); major = 'Both'; continue; }
    if (/English courses/.test(c.A || '')) { semester = 1; major = 'Both'; }
    if (/German courses/.test(c.A || '')) { semester = 1; major = 'Both'; }
    if (/For CSEN Major/.test(c.C || '')) { major = 'CS'; continue; }
    if (/For DMET Major/.test(c.C || '')) { major = 'DMET'; continue; }
    if (!c.B || !c.C) continue;
    if (!/^\d+(?:\.0)?$/.test(c.B)) { placeholders.push({ row, name: c.C, code: `${c.A} ${c.B}` }); continue; }
    const code = normalizeCode(`${c.A} ${Number(c.B)}`);
    const lectureHours = parseFloat(c.D) || 0, tutorialHours = parseFloat(c.E) || 0, labHours = parseFloat(c.F) || 0;
    const creditHours = lectureHours + tutorialHours + labHours;
    const language = /^(AS|SM|CPS|RPW|DE) /.test(code);
    const recommendedSemester = code.startsWith('DE ') ? Number(String(Number(c.B))[0]) : semester;
    const prerequisiteCodes = [c.H, c.I, c.J].filter(value => value && value !== 'X').map(normalizeCode);
    const entry = {
      code, name: c.C.trim(), creditHours, lectureHours, tutorialHours, labHours, totalHours: creditHours,
      courseType: language || code.startsWith('HUMA ') ? 'huma' : 'core', faculty: 'MET', major,
      recommendedSemester, offeringSeason: language ? 'Both' : recommendedSemester % 2 ? 'Winter' : 'Spring',
      prerequisiteCodes, sourceRows: [row], cohortSemesters: [recommendedSemester],
      cohorts: [{ major, semester: recommendedSemester }],
    };
    const existing = courses.get(code);
    if (existing) {
      if (existing.creditHours !== creditHours || existing.name !== entry.name) throw new Error(`Conflicting curriculum rows for ${code}.`);
      existing.major = existing.major === major ? major : 'Both';
      existing.sourceRows.push(row);
      existing.cohortSemesters = [...new Set([...existing.cohortSemesters, recommendedSemester])];
      existing.cohorts.push(...entry.cohorts);
    } else courses.set(code, entry);
  }
  for (const course of courses.values()) {
    for (const code of course.prerequisiteCodes) if (!courses.has(code)) throw new Error(`Unknown prerequisite ${code}.`);
    if (!course.creditHours) throw new Error(`Missing hours for ${course.code}.`);
  }
  return { courses: [...courses.values()], placeholders };
}

export function normalizeCode(value) {
  return value.trim().toUpperCase().replace(/([A-Z]+)\s*(\d+)/, '$1 $2');
}
