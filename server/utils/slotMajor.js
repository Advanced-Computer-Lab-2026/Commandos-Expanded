// MET/CS is stored as CS to match catalogue and scheduling records.
export function normalizeSlotMajor(value) {
  const major = String(value ?? '').trim().toUpperCase();
  if (['MET', 'CS', 'CSEN', 'MET/CS', 'MET/CSEN'].includes(major)) return 'CS';
  if (major === 'DMET') return 'DMET';
  if (['BOTH', 'CSEN/DMET', 'MET/DMET', 'CS/DMET'].includes(major)) return 'Both';
  return undefined;
}

export function eligibleSlotMajors(groups = []) {
  const majors = new Set(groups.flatMap(group => {
    const major = normalizeSlotMajor(group?.major);
    return major === 'Both' ? ['CS', 'DMET'] : major ? [major] : [];
  }));
  const allowed = ['CS', 'DMET'].filter(major => majors.has(major));
  if (allowed.length === 2) allowed.push('Both');
  return allowed;
}

export function defaultSlotMajor(groups) {
  const allowed = eligibleSlotMajors(groups);
  return allowed.includes('Both') ? 'Both' : allowed[0];
}

// Slots saved before major selection inherit their offering's eligibility.
export const effectiveSlotMajor = (slot, groups) => normalizeSlotMajor(slot.major)
  || (slot.major == null ? defaultSlotMajor(groups) : undefined);

// Missing majors on legacy schedule snapshots cover both majors.
export function slotMajorSet(major) {
  const normalized = normalizeSlotMajor(major);
  if (normalized === 'CS') return ['CS'];
  if (normalized === 'DMET') return ['DMET'];
  return ['CS', 'DMET'];
}

export const slotAllowsMajor = (slot, major, groups) =>
  (slot.major == null || Boolean(normalizeSlotMajor(slot.major)))
  && slotMajorSet(effectiveSlotMajor(slot, groups)).includes(normalizeSlotMajor(major));

export const slotMajorsOverlap = (a, b) =>
  slotMajorSet(a.major).some(major => slotMajorSet(b.major).includes(major));

export function slotMajorError(slot, groups) {
  const major = normalizeSlotMajor(slot.major);
  if (!major) return 'Select a valid major for every lecture, tutorial and lab slot.';
  if (!eligibleSlotMajors(groups).includes(major)) return 'Slot major must match the offering’s eligible majors.';
  return '';
}
