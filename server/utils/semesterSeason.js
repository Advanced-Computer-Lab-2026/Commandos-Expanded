import { ApiError } from './ApiError.js';
export function validateSemesterSeason(semester, season) {
  if (!Number.isInteger(semester) || semester < 1 || semester > 10) throw new ApiError(400, 'Semester must be an integer from 1 to 10.');
  if ((season === 'Winter' && semester % 2 === 0) || (season === 'Spring' && semester % 2 !== 0)) {
    throw new ApiError(400, `${season} terms require ${season === 'Winter' ? 'odd' : 'even'} semesters.`);
  }
}
