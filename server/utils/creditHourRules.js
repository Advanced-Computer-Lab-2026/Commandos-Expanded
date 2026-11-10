export const isProbation = student => student.gpa >= 3.7 || student.academicStanding === 'Probation';
export function standardCreditAllowance(student) {
  const semester = student.currentSemester;
  return semester >= 8 ? 24 : semester === 7 ? 28 : semester >= 5 ? 30 : 34;
}
export function creditAllowance(student) {
  const standard = standardCreditAllowance(student);
  return isProbation(student) ? Math.ceil(standard * 0.75) : standard;
}
