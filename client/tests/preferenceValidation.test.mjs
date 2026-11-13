import assert from 'node:assert/strict';
import test from 'node:test';
import { preferenceErrors } from '../src/utils/preferenceValidation.js';

const blank = () => ({ preferredDays: [], avoidedDays: [], desiredDaysOff: [], preferredTimeRanges: [], avoidedTimeRanges: [] });
const valid = form => Object.values(preferenceErrors(form)).every(messages => messages.length === 0);

test('empty preferences and an avoided day also requested off remain valid', () => {
  assert.ok(valid(blank()));
  assert.ok(valid({ ...blank(), avoidedDays: ['Friday'], desiredDaysOff: ['Friday'] }));
});

test('preferred days conflict with avoided days and requested days off', () => {
  const errors = preferenceErrors({ ...blank(), preferredDays: ['Sunday', 'Monday'], avoidedDays: ['Sunday'], desiredDaysOff: ['Monday'] });
  assert.equal(errors.preferredDays.length, 2);
  assert.match(errors.avoidedDays[0], /Sunday/);
  assert.match(errors.desiredDaysOff[0], /Monday/);
});

test('missing, equal, reversed and out-of-bounds times are rejected', () => {
  for (const [startTime, endTime] of [['', '12:00'], ['12:00', '12:00'], ['13:00', '12:00'], ['24:00', '25:00'], ['08:60', '12:00']]) {
    const errors = preferenceErrors({ ...blank(), preferredTimeRanges: [{ startTime, endTime }] });
    assert.equal(errors.preferredTimeRanges.length, 1);
    assert.match(errors.preferredTimeRanges[0], /start time earlier/);
  }
});

test('overlapping preferred/avoided times flag both affected groups', () => {
  const errors = preferenceErrors({ ...blank(), preferredTimeRanges: [{ startTime: '08:30', endTime: '12:30' }], avoidedTimeRanges: [{ startTime: '12:00', endTime: '14:00' }] });
  assert.match(errors.preferredTimeRanges[0], /overlaps/);
  assert.match(errors.avoidedTimeRanges[0], /overlaps/);
});

test('adjacent ranges share a boundary without conflicting', () => {
  assert.ok(valid({ ...blank(), preferredTimeRanges: [{ startTime: '08:30', endTime: '12:30' }], avoidedTimeRanges: [{ startTime: '12:30', endTime: '14:00' }] }));
});

test('validation does not mutate submitted preferences', () => {
  const form = { ...blank(), preferredDays: ['Sunday'], preferredTimeRanges: [{ startTime: '08:30', endTime: '12:00' }] };
  const before = structuredClone(form);
  preferenceErrors(form);
  assert.deepEqual(form, before);
});
