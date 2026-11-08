import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import { ApiError } from '../utils/ApiError.js';
import { slotsOverlap } from '../utils/offeringConflicts.js';
import { slotAllowsMajor } from '../utils/slotMajor.js';

const DAY_ORDER = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const id = value => String(value?._id ?? value ?? '');

/* The student's assigned slot that a request refers to, or undefined if the schedule has changed since it was submitted. */
export function findAssignedSlot(schedule, request) {
  return schedule.assignedSlots.find(slot => id(slot.course) === id(request.course)
    && slot.componentType === request.componentType && id(slot.slotId) === id(request.currentSlot?.slotId));
}

const meetingView = slot => ({
  slotId: id(slot.slotId ?? slot._id), groupNumber: slot.groupNumber ?? null, tutorialNumber: slot.tutorialNumber ?? null,
  day: slot.day ?? null, startTime: slot.startTime ?? null, endTime: slot.endTime ?? null, room: slot.room ?? null,
});

/*
 * The single rule set for "can this student move to this slot?". The comparison view (Req 47) shows its result and
 * approval (Req 48) enforces it, so what staff see and what the server accepts can never disagree.
 * `reasons` lists why a slot is NOT selectable; an empty list means it is a valid replacement.
 */
export function evaluateReplacement({ schedule, assignedSlot, offering, candidate, student }) {
  const reasons = [];
  if (id(candidate._id) === id(assignedSlot.slotId)) reasons.push({ code: 'current', message: "This is the student's current slot." });
  if (candidate.componentType !== assignedSlot.componentType) {
    reasons.push({ code: 'type', message: `Only a ${assignedSlot.componentType} can replace a ${assignedSlot.componentType}.` });
  }
  if (!offering.isPublished) reasons.push({ code: 'unpublished', message: 'The course offering is not published.' });
  // Students who have not declared a major can take any slot; otherwise the slot must be open to their major.
  if (student.major && !slotAllowsMajor(candidate, student.major, offering.eligibleMajorGroups)) {
    reasons.push({ code: 'major', message: `This slot is not open to ${student.major} students.` });
  }
  const consistent = Number.isInteger(candidate.maxCapacity) && Number.isInteger(candidate.assignedStudentCount)
    && candidate.remainingCapacity === candidate.maxCapacity - candidate.assignedStudentCount && candidate.remainingCapacity >= 0;
  if (!consistent) reasons.push({ code: 'inconsistent', message: 'The capacity figures for this slot are inconsistent. Ask an administrator to review the offering.' });
  else if (candidate.remainingCapacity < 1) reasons.push({ code: 'full', message: 'No seats remaining.' });

  // Timetable clashes are checked against every other slot in the student's schedule, never against the slot being replaced.
  const clashes = schedule.assignedSlots
    .filter(other => id(other._id) !== id(assignedSlot._id) && slotsOverlap(candidate, other))
    .map(other => {
      const course = schedule.selectedCourses.find(item => id(item.course) === id(other.course));
      return { courseCode: course?.courseCode ?? 'Another course', componentType: other.componentType, ...meetingView(other) };
    });
  if (clashes.length) {
    reasons.push({ code: 'clash', message: `Clashes with ${clashes.map(clash => `${clash.courseCode} ${clash.componentType}`).join(', ')}.` });
  }
  return { eligible: reasons.length === 0, hasSeats: consistent && candidate.remainingCapacity >= 1, clashes, reasons };
}

const seatsView = slot => ({
  maxCapacity: slot.maxCapacity, assignedStudentCount: slot.assignedStudentCount, remainingCapacity: slot.remainingCapacity,
});

/* Req 47: the student's current slot beside every other slot of the same type, with remaining seats and timetable clashes. */
export async function getSlotComparison(request, student) {
  if (request.status !== 'Pending') {
    throw new ApiError(409, `This request is already ${request.status.toLowerCase()}, so there is nothing left to compare.`);
  }
  const [schedule, course] = await Promise.all([
    Schedule.findOne({ _id: request.schedule, student: request.student }).lean(),
    Course.findById(request.course).select('code name').lean(),
  ]);
  if (!schedule) throw new ApiError(404, 'The schedule for this request no longer exists.');

  const base = {
    request: { id: id(request), status: request.status, componentType: request.componentType, preferenceNote: request.preferenceNote || '' },
    course: { id: id(request.course), code: course?.code ?? 'Unavailable course', name: course?.name ?? '' },
    schedule: { id: id(schedule), status: schedule.status, version: schedule.version, scheduleType: schedule.scheduleType },
  };
  const assignedSlot = findAssignedSlot(schedule, request);
  if (!assignedSlot) {
    return { ...base, stale: true, current: null, alternatives: [],
      staleReason: "The student's assigned slot has changed since this request was submitted. Reject it and ask the student to submit a new request." };
  }

  const offering = await CourseOffering.findOne({ _id: assignedSlot.courseOffering, term: request.term }).lean();
  const currentOffered = offering?.slots.find(slot => id(slot._id) === id(assignedSlot.slotId));
  if (!offering || !currentOffered) throw new ApiError(409, 'The course offering for the student\'s current slot is no longer available.');

  const alternatives = offering.slots
    .filter(slot => slot.componentType === assignedSlot.componentType && id(slot._id) !== id(assignedSlot.slotId))
    .map(slot => ({
      ...meetingView(slot), instructor: slot.instructor || null, ...seatsView(slot),
      ...evaluateReplacement({ schedule, assignedSlot, offering, candidate: slot, student }),
    }))
    .sort((a, b) => DAY_ORDER.indexOf(a.day) - DAY_ORDER.indexOf(b.day) || String(a.startTime).localeCompare(String(b.startTime)));

  return {
    ...base, stale: false,
    current: { ...meetingView(assignedSlot), instructor: currentOffered.instructor || null, ...seatsView(currentOffered) },
    alternatives,
  };
}
