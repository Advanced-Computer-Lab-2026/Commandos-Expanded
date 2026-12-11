import { ApiError } from './ApiError.js';
import { requiredSlotCount } from './courseSlotRequirements.js';
import { slotAllowsMajor, effectiveSlotMajor } from './slotMajor.js';

const id = value => String(value?._id ?? value ?? '');
const categories = ['preferredDays', 'avoidedDays', 'preferredTimeRanges', 'avoidedTimeRanges', 'preferredGroups', 'desiredDaysOff'];
const labels = { preferredDays: 'preferred days', avoidedDays: 'avoided days', preferredTimeRanges: 'preferred times',
  avoidedTimeRanges: 'avoided times', preferredGroups: 'preferred groups', desiredDaysOff: 'desired days off' };
const days = new Set(['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
const compare = (a, b) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
};

// Preferences are soft constraints. Their submitted category order is compared
// lexicographically, so many low-priority matches never outweigh a higher one.
export function planAutoFill({ schedule, courses, offerings, student, preference = {} }, { maxNodes = 100000 } = {}) {
  const order = [...new Set([...(preference?.priorityOrder || []), ...categories])]
    .filter(key => categories.includes(key) && preference?.[key]?.length);
  const cost = slot => order.map(key => {
    const values = preference[key];
    if (key === 'preferredDays') return Number(!values.includes(slot.day));
    if (key === 'avoidedDays' || key === 'desiredDaysOff') return Number(values.includes(slot.day));
    if (key === 'preferredGroups') return Number(!values.some(group => String(group).trim().toLowerCase() === String(slot.groupNumber).trim().toLowerCase()));
    if (key === 'preferredTimeRanges') return Number(!values.some(range => slot.startTime >= range.startTime && slot.endTime <= range.endTime));
    return Number(values.some(range => slot.startTime < range.endTime && range.startTime < slot.endTime));
  });
  const fixed = [...schedule.assignedSlots];
  const used = new Set(fixed.map(slot => id(slot.slotId)));
  const tasks = [];
  for (const row of schedule.selectedCourses.filter(row => !row.isBachelorProject)) {
    const course = courses.find(course => id(course) === id(row.course));
    if (!course || course.isDeleted) throw new ApiError(409, `${row.courseCode}: correct the catalogue record before auto-filling.`);
    const offering = offerings.find(offering => id(offering.course) === id(course) && offering.isPublished);
    for (const componentType of ['lecture', 'tutorial', 'lab']) {
      const missing = requiredSlotCount(course, componentType) - fixed.filter(slot => id(slot.course) === id(course) && slot.componentType === componentType).length;
      if (missing <= 0) continue;
      const candidates = (offering?.slots || []).filter(slot => slot.componentType === componentType && !used.has(id(slot))
        && days.has(slot.day) && time.test(slot.startTime || '') && time.test(slot.endTime || '') && slot.startTime < slot.endTime
        && slot.room?.trim() && slot.groupNumber?.trim() && Number.isInteger(slot.maxCapacity) && slot.maxCapacity > 0
        && Number.isInteger(slot.remainingCapacity) && slot.remainingCapacity > 0
        && Number.isInteger(slot.assignedStudentCount) && slot.assignedStudentCount >= 0
        && slot.maxCapacity === slot.remainingCapacity + slot.assignedStudentCount
        && (student.major ? slotAllowsMajor(slot, student.major, offering.eligibleMajorGroups)
          : effectiveSlotMajor(slot, offering.eligibleMajorGroups) === 'Both')
        && !fixed.some(existing => overlaps(existing, slot)))
        .map(slot => ({ course: course._id, courseOffering: offering._id, slotId: slot._id,
          componentType, major: slot.major || effectiveSlotMajor(slot, offering.eligibleMajorGroups),
          groupNumber: slot.groupNumber, tutorialNumber: slot.tutorialNumber, day: slot.day,
          startTime: slot.startTime, endTime: slot.endTime, room: slot.room, capacityReserved: true }))
        .sort((a, b) => compare(cost(a), cost(b)) || id(a.slotId).localeCompare(id(b.slotId)));
      if (candidates.length < missing) throw new ApiError(409, `${course.code}: not enough eligible, available ${componentType} meetings to fill the draft. Existing slots are unchanged.`);
      // Repeated meetings choose combinations, not permutations.
      for (let index = 0; index < missing; index++) tasks.push({ key: `${id(course)}:${componentType}`, candidates, index });
    }
  }
  tasks.sort((a, b) => a.candidates.length - b.candidates.length || a.key.localeCompare(b.key) || a.index - b.index);
  let best = null, bestCost = null, nodes = 0, limited = false;
  const chosen = [], last = new Map();
  function visit(depth, score) {
    if (++nodes > maxNodes) { limited = true; return; }
    if (bestCost && compare(score, bestCost) >= 0) return;
    if (depth === tasks.length) { best = [...chosen]; bestCost = score; return; }
    const task = tasks[depth], previous = last.get(task.key);
    for (let index = (previous ?? -1) + 1; index < task.candidates.length; index++) {
      // Count rejected candidates too, bounding work even in dense clash sets.
      if (++nodes > maxNodes) { limited = true; break; }
      const slot = task.candidates[index];
      if (chosen.some(existing => id(existing.slotId) === id(slot.slotId) || overlaps(existing, slot))) continue;
      chosen.push(slot); last.set(task.key, index);
      visit(depth + 1, score.map((value, i) => value + cost(slot)[i]));
      chosen.pop();
      if (previous === undefined) last.delete(task.key); else last.set(task.key, previous);
      if (limited || bestCost?.every(value => value === 0)) break;
    }
  }
  visit(0, order.map(() => 0));
  if (!best) throw new ApiError(409, limited
    ? 'Auto-fill reached its search limit without a complete schedule. Assign some meetings manually and try again. Existing slots are unchanged.'
    : 'No complete clash-free schedule is available for these courses with the existing assigned slots. Existing slots are unchanged.');
  const all = [...fixed, ...best];
  const unmet = order.filter((key, index) => all.some(slot => cost(slot)[index] > 0));
  const warnings = [];
  if (unmet.length) warnings.push(`Some preferences could not be met: ${unmet.map(key => labels[key]).join(', ')}.`);
  if (preference?.optionalNote?.trim()) warnings.push('Review the student’s free-text preference note manually.');
  if (limited) warnings.push('A complete schedule was found within the search limit; a better preference match may exist.');
  return { slots: best, warnings };
}
