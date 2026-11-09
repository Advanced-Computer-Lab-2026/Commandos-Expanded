import { defaultOfferingGroups, normalizeOfferingMajor } from './offeringValidation.js';
import { slotAllowsMajor } from './slotMajor.js';
import { tracksAttendTogether, sameOfferingGroup } from './offeringTracks.js';
const refId = value => typeof value === 'object' && value !== null ? value._id : value;
export const templateSelectionKey = (course, component) => refId(course) + ':' + component;
export const templateReferenceKey = reference => reference.courseOffering + ':' + reference.slotId;

export function groupTemplateSlots(slots) {
  const selections = {};
  for (const slot of slots) {
    const key = templateSelectionKey(slot.course, slot.componentType);
    (selections[key] ??= []).push({ courseOffering: refId(slot.courseOffering), slotId: refId(slot.slotId) });
  }
  return selections;
}
export function selectedTemplateReferences(selections, courseIds) {
  return Object.entries(selections).filter(([key]) => courseIds.some(id => key.startsWith(id + ':'))).flatMap(([, references]) => references);
}
export function templateMeetingError(meetings) {
  const used = new Set();
  for (let i = 0; i < meetings.length; i++) {
    const meeting = meetings[i];
    const key = templateReferenceKey(meeting);
    if (used.has(key)) return 'The same slot cannot be selected more than once.';
    used.add(key);
  }
  for (let i = 0; i < meetings.length; i++) for (const other of meetings.slice(i + 1)) {
    const meeting = meetings[i];
    if (tracksAttendTogether(meeting, other) && meeting.day === other.day && meeting.startTime < other.endTime && other.startTime < meeting.endTime) {
      return 'Selected slots overlap. Choose a timetable without clashes.';
    }
  }
  return null;
}

export function offeringSlotsForTemplateGroup(offerings, groupNumber, major, semester, term) {
  return offerings.filter(offering => {
    if (term && String(refId(offering.term)) !== String(term)) return false;
    if (!major || semester == null) return true;
    const groups = offering.eligibleMajorGroups?.length ? offering.eligibleMajorGroups : defaultOfferingGroups(offering.course);
    return groups.some(group => [major, 'Both'].includes(normalizeOfferingMajor(group.major)) && Number(group.semester) === Number(semester));
  }).map(offering => ({ ...offering, slots: (offering.slots || []).filter(slot => sameOfferingGroup(slot.groupNumber, groupNumber) && (!major || slotAllowsMajor(slot, major, offering.eligibleMajorGroups))) }));
}
