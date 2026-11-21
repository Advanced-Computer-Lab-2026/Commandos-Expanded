// Curriculum contact hours: two hours represent one weekly meeting. A partial
// two-hour block still needs a meeting in the university's fixed timetable.
export function requiredSlotCount(course, component) {
  const value = Number(course?.[component + 'Hours'] || 0);
  return Number.isFinite(value) && value > 0 ? Math.ceil(value / 2) : 0;
}

export function requiredCourseSlots(course) {
  return Object.fromEntries(['lecture', 'tutorial', 'lab'].map(type => [type, requiredSlotCount(course, type)]));
}
