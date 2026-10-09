import { normalizeGroupLabel } from './offeringTracks.js';
export function exclusiveGroupKey(slot) {
  if (!['tutorial', 'lab'].includes(slot.componentType)) return null;
  return JSON.stringify([String(slot.courseOffering), slot.componentType, normalizeGroupLabel(slot.groupNumber), String(slot.tutorialNumber ?? '').trim().toUpperCase()]);
}

export function exclusiveGroupConflict(slots, otherTemplates) {
  const reserved = new Set(otherTemplates.flatMap(template => template.slots.map(exclusiveGroupKey).filter(Boolean)));
  const conflict = slots.find(slot => reserved.has(exclusiveGroupKey(slot)));
  return conflict ? conflict.componentType[0].toUpperCase() + conflict.componentType.slice(1) + ' group ' + conflict.groupNumber + ' is already selected by another schedule template for this course offering. Choose a different group.' : null;
}
