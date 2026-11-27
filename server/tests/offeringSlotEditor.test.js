import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slotKey, replaceEditedSlot } from '../../client/src/utils/offeringSlots.js';
import { capacitySlots } from '../controllers/courseOfferingController.js';
import { offeringInstructorSelectionError, offeringInstructorSelectionHint } from '../../client/src/utils/offeringInstructors.js';

const mixedCourse = { lectureHours: 2, tutorialHours: 2, labHours: 0 };

test('offering creation requires a lecturer as well as an instructor', () => {
  const selected = [
    { _id: 'amira', fullName: 'Amira Yassin', role: 'Instructor' },
    { _id: 'ahmed', fullName: 'Ahmed Mostafa', role: 'Instructor' },
  ];
  assert.match(offeringInstructorSelectionError([], mixedCourse), /one lecturer and one instructor/);
  assert.match(offeringInstructorSelectionError(selected, mixedCourse), /one lecturer/);
  assert.match(offeringInstructorSelectionError([{ role: 'Lecturer' }, { role: 'Lecturer' }], mixedCourse), /one instructor/);
  assert.equal(offeringInstructorSelectionError([...selected, { role: 'Lecturer' }], mixedCourse), '');
});

test('removing either required role blocks progression again', () => {
  const selected = [{ role: 'Lecturer' }, { role: 'Instructor' }];
  assert.equal(offeringInstructorSelectionError(selected, mixedCourse), '');
  assert.match(offeringInstructorSelectionError(selected.slice(0, 1), mixedCourse), /one instructor/);
  assert.match(offeringInstructorSelectionError(selected.slice(1), mixedCourse), /one lecturer/);
  assert.match(offeringInstructorSelectionError([{ role: 'Lecturer' }, { role: 'Teaching Assistant' }], mixedCourse), /one instructor/);
});

test('catalogue hours determine the required teaching roles for every component combination', () => {
  for (let mask = 1; mask < 8; mask++) {
    const course = { lectureHours: mask & 1 ? 2 : 0, tutorialHours: mask & 2 ? 2 : 0, labHours: mask & 4 ? 2 : 0 };
    const lecturer = { role: 'Lecturer' }, instructor = { role: 'Instructor' };
    const expected = [course.lectureHours ? lecturer : null, course.tutorialHours || course.labHours ? instructor : null].filter(Boolean);
    assert.equal(offeringInstructorSelectionError(expected, course), '');
    assert.ok(offeringInstructorSelectionError([], course));
    for (const person of expected) assert.ok(offeringInstructorSelectionError(expected.filter(item => item !== person), course));
    assert.equal(offeringInstructorSelectionHint(course), `Select at least ${expected.map(person => `one ${person.role.toLowerCase()}`).join(' and ')}.`);
  }
});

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
