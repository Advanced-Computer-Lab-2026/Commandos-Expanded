import { OFFERING_PERIODS } from './offeringPeriods.js';

// Display legacy labs and meetings outside the fixed periods without changing
// their actual times. A meeting in a gap belongs to the next displayed period.
export function timetablePeriodIndex(time = '00:00') {
  const index = OFFERING_PERIODS.findIndex(period => time < period.e);
  return index < 0 ? OFFERING_PERIODS.length - 1 : index;
}
