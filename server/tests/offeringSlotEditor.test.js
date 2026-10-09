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

test('fixed slot choices use afternoon 24-hour timings and update both ends together', async () => {
  const { offeringPeriodTimes } = await import('../../client/src/utils/offeringPeriods.js');
  assert.deepEqual(offeringPeriodTimes('11:45'), { startTime: '11:45', endTime: '13:15' });
  assert.deepEqual(offeringPeriodTimes('13:45'), { startTime: '13:45', endTime: '15:15' });
  assert.deepEqual(offeringPeriodTimes('15:45'), { startTime: '15:45', endTime: '17:15' });
  assert.equal(offeringPeriodTimes('08:30'), null);
  const old = { _id: 'slot', major: 'Both', maxCapacity: 25, assignedStudentCount: 5, startTime: '08:30', endTime: '10:00' };
  const edited = replaceEditedSlot([old], { ...old, major: 'DMET', ...offeringPeriodTimes('10:00') });
  const saved = capacitySlots(edited, [old])[0];
  assert.equal(saved.major, 'DMET');
  assert.equal(saved.startTime, '10:00');
  assert.equal(saved.endTime, '11:30');
  assert.equal(saved.assignedStudentCount, 5);
  assert.equal(saved.remainingCapacity, 20);
});
