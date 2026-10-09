import { sameOfferingGroup, sameTutorial, tutorialGroupError, tracksAttendTogether } from './offeringTracks.js';
import { normalizeOfferingMajor } from './offeringValidation.js';

export function sharedOfferingCohort(groups = [], otherGroups = []) {
  return groups.find(a => otherGroups.some(b => Number(a.semester) === Number(b.semester)
    && (normalizeOfferingMajor(a.major) === 'Both' || normalizeOfferingMajor(b.major) === 'Both'
      || normalizeOfferingMajor(a.major) === normalizeOfferingMajor(b.major))));
}
// Shared rules: adjacent meetings are allowed; any partial overlap is a conflict.
export function slotsOverlap(a, b) {
  return a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
}

export function offeringSlotConflictError(slots, externalSlots = [], eligibleMajorGroups = []) {
  const ownershipError = tutorialGroupError(slots);
  if (ownershipError) return ownershipError;
  for (let i = 0; i < slots.length; i++) {
    const a = slots[i];
    for (const b of slots.slice(i + 1)) {
      if (!slotsOverlap(a, b)) continue;
      if (sameOfferingGroup(a.groupNumber, b.groupNumber) &&
          ((a.componentType === 'lecture' && ['tutorial', 'lab'].includes(b.componentType)) ||
           (b.componentType === 'lecture' && ['tutorial', 'lab'].includes(a.componentType)))) {
        return 'A tutorial/lab for Group ' + a.groupNumber + ' overlaps with its own lecture.';
      }
      if (a.room && a.room === b.room) return 'Timetable conflict: room ' + a.room + ' is double-booked.';
      if (a.instructor && a.instructor === b.instructor) return 'Timetable conflict: instructor ' + a.instructor + ' is double-booked.';
      if (sameOfferingGroup(a.groupNumber, b.groupNumber) && sameTutorial(a.tutorialNumber, b.tutorialNumber) && ['tutorial', 'lab'].includes(a.componentType) && ['tutorial', 'lab'].includes(b.componentType)) return 'Timetable conflict: group ' + a.groupNumber + ' has overlapping tutorial/lab meetings.';
    }
    for (const b of externalSlots) {
      if (!slotsOverlap(a, b)) continue;
      const cohort = sharedOfferingCohort(eligibleMajorGroups, b.eligibleMajorGroups);
      if (cohort && sameOfferingGroup(a.groupNumber, b.groupNumber) && tracksAttendTogether(a, b)) {
        return `Timetable conflict: Group ${a.groupNumber} has overlapping ${a.componentType} and ${b.componentType} meetings in semester ${cohort.semester}${b.courseCode ? ' with ' + b.courseCode : ''}.`;
      }
      if (a.room && a.room === b.room) return 'Timetable conflict: room ' + a.room + ' is already occupied by another course.';
      if (a.instructor && a.instructor === b.instructor) return 'Timetable conflict: instructor ' + a.instructor + ' is already scheduled in another course.';
    }
  }
  return null;
}
