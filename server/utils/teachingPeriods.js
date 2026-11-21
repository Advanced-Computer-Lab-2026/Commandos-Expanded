export const TEACHING_PERIODS = Object.freeze([
  ['08:15', '09:45'],
  ['10:00', '11:30'],
  ['11:45', '13:15'],
  ['13:45', '15:15'],
  ['15:45', '17:15'],
].map(([startTime, endTime]) => Object.freeze({ startTime, endTime })));

export const FIXED_TEACHING_PERIOD_ERROR = 'Lectures and tutorials must use one of the five slots: 08:15–09:45, 10:00–11:30, 11:45–13:15, 13:45–15:15 or 15:45–17:15.';

export function isTeachingPeriod(startTime, endTime) {
  return TEACHING_PERIODS.some(period => period.startTime === startTime && period.endTime === endTime);
}
