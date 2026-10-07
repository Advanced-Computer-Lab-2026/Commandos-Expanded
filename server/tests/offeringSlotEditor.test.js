import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slotKey, replaceEditedSlot } from '../../client/src/utils/offeringSlots.js';
import { capacitySlots } from '../controllers/courseOfferingController.js';

for (const componentType of ['lecture', 'tutorial', 'lab']) {
  test(`${componentType}: editing survives earlier deletion without overwriting an occupied slot`, () => {
    const original = [
      { _id: 'before', componentType, maxCapacity: 25, assignedStudentCount: 0 },
      { _id: 'edited', componentType, maxCapacity: 25, assignedStudentCount: 0 },
      { _id: 'occupied', componentType, maxCapacity: 25, assignedStudentCount: 5 },
    ];
    const remaining = original.filter(slot => slot._id !== 'before');
    const result = replaceEditedSlot(remaining, { ...original[1], room: 'New room' });
    assert.equal(result.length, 2);
    assert.equal(result[0]._id, 'edited');
    assert.equal(result[0].room, 'New room');
    assert.deepEqual(result[1], original[2]);
    assert.equal(capacitySlots(result, original)[1].assignedStudentCount, 5);
    assert.throws(() => replaceEditedSlot(original.filter(slot => slot._id !== 'edited'), original[1]), /was removed/);
  });
}
test('unsaved slots have stable separate identities and never replace persisted slots', () => {
  const slots = [{ _clientKey: 'new-a', room: 'A' }, { _clientKey: 'new-b', room: 'B' }, { _id: 'saved', room: 'C' }];
  assert.equal(slotKey(slots[0]), 'new-a');
  const edited = replaceEditedSlot(slots, { ...slots[1], room: 'Changed' });
  assert.equal(edited[0].room, 'A');
  assert.equal(edited[1].room, 'Changed');
  assert.equal(edited[2].room, 'C');
});
