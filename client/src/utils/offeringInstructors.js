function requiredRoles(course) {
  const lecture = Number(course?.lectureHours) > 0;
  const practical = Number(course?.tutorialHours) > 0 || Number(course?.labHours) > 0;
  return [...(lecture ? ['Lecturer'] : []), ...(practical || !lecture ? ['Instructor'] : [])];
}

const roleDescription = roles => roles.map(role => `one ${role.toLowerCase()}`).join(' and ');

export function offeringInstructorSelectionHint(course) {
  return `Select at least ${roleDescription(requiredRoles(course))}.`;
}

export function offeringInstructorSelectionError(instructors, course) {
  const missing = requiredRoles(course).filter(role => !instructors.some(person => (person.role || 'Instructor') === role));
  return missing.length ? `Choose at least ${roleDescription(missing)} to continue.` : '';
}
