// Shared rules: adjacent meetings are allowed; any partial overlap is a conflict.
export function slotsOverlap(a, b) {
  return a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
}

export function offeringSlotConflictError(slots, externalSlots = []) {
  for (let i = 0; i < slots.length; i++) {
    const a = slots[i];
    for (const b of slots.slice(i + 1)) {
      if (!slotsOverlap(a, b)) continue;
      if (a.groupNumber && a.groupNumber === b.groupNumber &&
          ((a.componentType === 'lecture' && ['tutorial', 'lab'].includes(b.componentType)) ||
           (b.componentType === 'lecture' && ['tutorial', 'lab'].includes(a.componentType)))) {
        return 'A tutorial/lab for Group ' + a.groupNumber + ' overlaps with its own lecture.';
      }
      if (a.room && a.room === b.room) return 'Timetable conflict: room ' + a.room + ' is double-booked.';
      if (a.instructor && a.instructor === b.instructor) return 'Timetable conflict: instructor ' + a.instructor + ' is double-booked.';
      if (a.tutorialNumber && a.tutorialNumber === b.tutorialNumber) return 'Timetable conflict: tutorial/lab ' + a.tutorialNumber + ' has overlapping meetings.';
    }
    for (const b of externalSlots) {
      if (!slotsOverlap(a, b)) continue;
      if (a.room && a.room === b.room) return 'Timetable conflict: room ' + a.room + ' is already occupied by another course.';
      if (a.instructor && a.instructor === b.instructor) return 'Timetable conflict: instructor ' + a.instructor + ' is already scheduled in another course.';
    }
  }
  return null;
}
