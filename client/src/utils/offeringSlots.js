// Unsaved slots have a client key; persisted slots use MongoDB's stable identifier.
export const slotKey = slot => String(slot?._id ?? slot?._clientKey ?? '');

export function replaceEditedSlot(slots, edited) {
  const key = slotKey(edited);
  if (!key || !slots.some(slot => slotKey(slot) === key)) {
    throw new Error('This slot was removed. Close the editor and select an existing slot.');
  }
  return slots.map(slot => slotKey(slot) === key ? edited : slot);
}
