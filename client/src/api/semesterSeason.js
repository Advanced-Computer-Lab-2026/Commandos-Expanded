export function semesterSeasonError(semester, season) {
  if ((season === 'Winter' && Number(semester) % 2 === 0) || (season === 'Spring' && Number(semester) % 2 !== 0)) {
    return `${season} terms require ${season === 'Winter' ? 'odd' : 'even'} semesters.`;
  }
  return '';
}
