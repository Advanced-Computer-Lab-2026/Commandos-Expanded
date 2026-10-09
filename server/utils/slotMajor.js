import { ApiError } from './ApiError.js';
import { normalizeOfferingMajor, offeringSlotMajorError } from './offeringValidation.js';
export const slotMatchesMajor = (slot, major) => !slot.major || normalizeOfferingMajor(slot.major) === 'Both' || normalizeOfferingMajor(slot.major) === normalizeOfferingMajor(major);

export function validateSlotMajors(slots, existing = [], groups = [], course) {
  for (const slot of slots) {
    const old = slot._id ? existing.find(item => String(item._id) === String(slot._id)) : null;
    // Existing legacy slots may retain their absent major; new slots require a choice.
    if (!slot.major && old && !old.major) continue;
    const message = offeringSlotMajorError(slot.major, course, groups);
    if (message) throw new ApiError(400, message);
    slot.major = normalizeOfferingMajor(slot.major);
  }
}
