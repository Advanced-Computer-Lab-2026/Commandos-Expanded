import test from 'node:test';
import assert from 'node:assert/strict';
import { TEACHING_PERIODS } from '../utils/teachingPeriods.js';
import { OFFERING_PERIODS } from '../../client/src/utils/offeringPeriods.js';
import { offeringSlotDetailsError as serverError } from '../utils/offeringValidation.js';
import { offeringSlotDetailsError as clientError } from '../../client/src/utils/offeringValidation.js';

const course = { lectureHours: 2, tutorialHours: 2, labHours: 2 };
const groups = [{ major: 'Both', semester: 5 }];
const slot = { major: 'Both', groupNumber: '1', tutorialNumber: '1', day: 'Sunday', room: 'H1', maxCapacity: 20 };

test('client and server use the five requested teaching periods', () => {
  assert.deepEqual(TEACHING_PERIODS, OFFERING_PERIODS.map(p => ({ startTime: p.s, endTime: p.e })));
});
test('all five exact periods are accepted for lectures and tutorials', () => {
  for (const componentType of ['lecture', 'tutorial']) for (const period of TEACHING_PERIODS) {
    for (const validate of [serverError, clientError]) assert.equal(validate({ ...slot, componentType, ...period }, course, groups), '');
  }
});
test('custom starts, ends, mixed periods and extended sessions are rejected by both validators', () => {
  for (const componentType of ['lecture', 'tutorial']) for (const [startTime, endTime] of [
    ['08:00', '09:30'], ['08:15', '10:00'], ['08:15', '11:30'], ['09:45', '11:15'], ['15:45', '17:00'],
  ]) {
    const input = { ...slot, componentType, startTime, endTime };
    assert.match(serverError(input, course, groups), /five slots/);
    assert.equal(serverError(input, course, groups), clientError(input, course, groups));
  }
});
test('labs retain custom valid times', () => {
  for (const validate of [serverError, clientError]) assert.equal(validate({ ...slot, componentType: 'lab', startTime: '08:00', endTime: '10:00' }, course, groups), '');
});
