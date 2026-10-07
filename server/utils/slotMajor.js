import { ApiError } from './ApiError.js';
export const slotMatchesMajor = (slot, major) => !slot.major || slot.major === 'Both' || slot.major === major;

export function validateSlotMajors(slots, existing = [], groups = []) {
  const eligible = new Set(groups.flatMap(group => group.major === 'Both' ? ['CS', 'DMET'] : [group.major]));
  for (const slot of slots) {
    const old = existing.find(item => String(item._id) === String(slot._id));
    // Existing legacy slots may keep their absent major; new slots need an explicit choice.
    if (!slot.major && old && !old.major) continue;
    if (!['CS', 'DMET', 'Both'].includes(slot.major)) throw new ApiError(400, 'Select CS, DMET or Both as the major for every new slot.');
    const selected = slot.major === 'Both' ? ['CS', 'DMET'] : [slot.major];
    if (eligible.size && selected.some(major => !eligible.has(major))) throw new ApiError(400, 'Slot major must belong to the offering’s eligible majors.');
  }
}
