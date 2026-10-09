import { slotMajorSet } from './slotMajor.js';
import { normalizeGroupLabel } from './offeringTracks.js';
export function exclusiveGroupKey(slot) {
  if (!['tutorial', 'lab'].includes(slot.componentType)) return null;
  return JSON.stringify([String(slot.courseOffering), slot.componentType, normalizeGroupLabel(slot.groupNumber), String(slot.tutorialNumber ?? '').trim().toUpperCase()]);
}

// Reservations belong to the selecting template major, even for a joint slot.
export function exclusiveGroupKeys(slot, templateMajor = slot.major) {
  const key = exclusiveGroupKey(slot);
  return key ? slotMajorSet(templateMajor).map(major => key + ':' + major) : [];
}

export function exclusiveGroupConflict(slots, otherTemplates, templateMajor) {
  const reserved = new Set(otherTemplates.flatMap(template => template.slots.flatMap(slot => exclusiveGroupKeys(slot, template.major))));
  const conflict = slots.find(slot => exclusiveGroupKeys(slot, templateMajor).some(key => reserved.has(key)));
  return conflict ? conflict.componentType[0].toUpperCase() + conflict.componentType.slice(1) + ' group ' + conflict.groupNumber + ' is already selected by another schedule template for this major and course offering. Choose a different tutorial/lab number.' : null;
}
