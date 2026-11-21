import assert from 'node:assert/strict';
import test from 'node:test';
import { buildWeeklySchedule, WEEKLY_PERIODS, WEEK_DAYS } from '../src/utils/weeklySchedule.js';

const session = (startTime, endTime, extra = {}) => ({ day: 'Monday', startTime, endTime, courseCode: 'CS101', ...extra });

test('the five horizontal periods use the requested times including afternoon slots', () => {
  assert.deepEqual(WEEKLY_PERIODS.map(({ s, e }) => [s, e]), [
    ['08:15', '09:45'], ['10:00', '11:30'], ['11:45', '13:15'], ['13:45', '15:15'], ['15:45', '17:15'],
  ]);
});

test('all seven days remain rows even with an empty schedule', () => {
  const { days } = buildWeeklySchedule([]);
  assert.deepEqual(days.map(({ day }) => day), WEEK_DAYS);
  assert.ok(days.every(day => !day.hasSessions && day.lanes.length === 1));
});

test('each standard session occupies its corresponding column', () => {
  const slots = WEEKLY_PERIODS.map(({ s, e }) => session(s, e));
  const monday = buildWeeklySchedule(slots).days.find(day => day.day === 'Monday');
  assert.equal(monday.lanes.length, 1);
  assert.deepEqual(monday.lanes[0].map(({ first, last }) => [first, last]), [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]]);
});

test('a long lab spans covered periods once and overlapping sessions remain visible', () => {
  const lab = session('08:15', '11:30', { componentType: 'lab' });
  const lecture = session('10:00', '11:30');
  const monday = buildWeeklySchedule([lab, lecture]).days.find(day => day.day === 'Monday');
  assert.equal(monday.lanes.length, 2);
  assert.deepEqual(monday.lanes[0][0], { slot: lab, first: 0, last: 1 });
  assert.equal(monday.lanes[1][0].slot, lecture);
});

test('period boundaries do not spill into adjacent slots', () => {
  const monday = buildWeeklySchedule([session('09:00', '09:45'), session('10:00', '10:30')]).days.find(day => day.day === 'Monday');
  assert.deepEqual(monday.lanes[0].map(({ first, last }) => [first, last]), [[0, 0], [1, 1]]);
});

test('break-time and evening sessions remain available outside the standard grid', () => {
  const slots = [session('09:45', '10:00'), session('18:00', '19:30')];
  const result = buildWeeklySchedule(slots);
  assert.deepEqual(result.outside, slots);
  assert.equal(result.invalidCount, 0);
  assert.equal(result.days.find(day => day.day === 'Monday').hasSessions, true);
});

test('invalid times and days are reported without changing the source data', () => {
  const slots = [session('09:45', '08:15'), session('25:00', '26:00'), session(null, '10:00'), session('08:15', '09:45', { day: 'Unknown' })];
  const original = structuredClone(slots);
  assert.equal(buildWeeklySchedule(slots).invalidCount, 4);
  assert.deepEqual(slots, original);
});
