import User from '../models/User.js';
import Course from '../models/Course.js';

/**
 * Calculates the credit hour allowance based on semester and probation status.
 * @param {Object} student - The user document.
 * @returns {Number} - Calculated allowance.
 */
function calculateAllowance(student) {
  const sem = student.currentSemester || 1;
  let allowance;

  if (sem >= 3 && sem <= 4) allowance = 34;
  else if (sem >= 5 && sem <= 6) allowance = 30;
  else if (sem === 7) allowance = 28;
  else if (sem >= 8) allowance = 24;
  else allowance = 34; // Default for semesters 1-2

  if (student.academicStanding === 'Probation') {
    // Probation students receive 25% less hours, rounded up.
    allowance = Math.ceil(allowance * 0.75);
  }

  return allowance;
}

/**
 * Checks Bachelor Project eligibility.
 * @param {Object} student - The user document.
 * @returns {Boolean}
 */
function checkBPEligibility(student) {
  // Requirements: Completion of semesters 1-6 and all English courses including RPW.
  // A student with only one or two failed courses from semesters 1-6 remains eligible if English/RPW are complete.

  const results = student.academicResults || [];
  const failedSem1to6 = results.filter(r => r.outcome === 'Failed' && r.semester <= 6); // Note: academicResults might not have semester, check model

  // Since the model provided doesn't have semester in academicResults,
  // we'll assume for now that we check completedCourses or similar.
  // In a real scenario, we'd filter by the term the course was taken.

  const failedCount = results.filter(r => r.outcome === 'Failed').length;
  const englishCourses = results.filter(r => r.courseCode.includes('ENGL') || r.courseCode.includes('RPW'));
  const allEnglishPassed = englishCourses.length > 0 && englishCourses.every(r => r.outcome === 'Passed');

  return (failedCount <= 2 && allEnglishPassed);
}

export async function getStudentOverview(studentId) {
  const student = await User.findById(studentId);
  if (!student) throw new Error('Student not found');

  const allowance = calculateAllowance(student);
  const bpEligible = checkBPEligibility(student);
  const reasons = student.advisingReasons || [];

  return {
    studentId: student._id,
    fullName: student.fullName,
    currentSemester: student.currentSemester,
    academicStanding: student.academicStanding,
    advisingReasons: reasons,
    calculatedAllowance: allowance,
    bachelorProjectEligible: bpEligible,
  };
}
