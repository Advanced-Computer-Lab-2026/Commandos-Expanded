export function requiredOfferingComponentsError(course, slots = []) {
  const present = new Set((Array.isArray(slots) ? slots : []).map(slot => slot.componentType));
  const missing = ['lecture', 'tutorial', 'lab'].filter(type => Number(course?.[type + 'Hours']) > 0 && !present.has(type));
  if (!missing.length) return '';
  return `Add at least one slot for each required catalogue component: ${missing.map(type => type[0].toUpperCase() + type.slice(1)).join(', ')}.`;
}
