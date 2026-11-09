export const OFFERING_PERIODS = [
  { label: '1st (8:15-9:45)', s: '08:15', e: '09:45' },
  { label: '2nd (10:00-11:30)', s: '10:00', e: '11:30' },
  { label: '3rd (11:45-1:15)', s: '11:45', e: '13:15' },
  { label: '4th (1:45-3:15)', s: '13:45', e: '15:15' },
  { label: '5th (3:45-5:15)', s: '15:45', e: '17:15' },
];

export function offeringPeriodTimes(startTime) {
  const period = OFFERING_PERIODS.find(item => item.s === startTime);
  return period ? { startTime: period.s, endTime: period.e } : null;
}
