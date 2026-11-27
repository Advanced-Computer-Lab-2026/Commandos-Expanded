export function offeringInstructorSelectionError(instructors) {
  const lecturer = instructors.some(person => person.role === 'Lecturer');
  const instructor = instructors.some(person => (person.role || 'Instructor') === 'Instructor');
  if (!lecturer && !instructor) return 'Choose at least one lecturer and one instructor to continue.';
  if (!lecturer) return 'Choose at least one lecturer to continue.';
  if (!instructor) return 'Choose at least one instructor to continue.';
  return '';
}
