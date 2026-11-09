import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
import { defaultOfferingGroups, validateOfferingEligibility } from '../utils/offeringValidation.js';
import { ApiError } from '../utils/ApiError.js';

export async function validateOfferingSetup({ courseId, termId, groups, selectedSemesters, selectedMajors, season, academicYear, allowDeletedCourse = false }) {
  const term = await AcademicTerm.findById(termId);
  if (!term) throw new ApiError(404, 'Academic term not found.');
  if (season !== undefined && season !== term.season) throw new ApiError(400, 'Offering season must match the selected term.');
  if (academicYear !== undefined && academicYear !== term.academicYear) throw new ApiError(400, 'Offering academic year must match the selected term.');
  const course = await Course.findById(courseId);
  if (!course || (course.isDeleted && !allowDeletedCourse)) throw new ApiError(404, 'Course not found.');
  const selections = groups !== undefined ? { eligibleMajorGroups: groups }
    : selectedSemesters !== undefined || selectedMajors !== undefined ? { selectedSemesters, selectedMajors }
      : { eligibleMajorGroups: defaultOfferingGroups(course) };
  const eligibleMajorGroups = validateOfferingEligibility({ term, course, ...selections });
  return { course, term, eligibleMajorGroups };
}
