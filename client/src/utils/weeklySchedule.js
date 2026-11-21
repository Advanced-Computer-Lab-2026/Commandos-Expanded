import { OFFERING_PERIODS } from './offeringPeriods.js';

export const WEEK_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
export const WEEKLY_PERIODS = OFFERING_PERIODS.map((period, index) => ({
  ...period,
  title: `Slot ${index + 1}`,
  timeLabel: period.label.slice(period.label.indexOf('(') + 1, -1),
}));

export function timeMinutes(time) {
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function buildWeeklySchedule(slots) {
  const valid = slots.filter(slot => WEEK_DAYS.includes(slot.day)
    && timeMinutes(slot.startTime) !== null && timeMinutes(slot.endTime) !== null
    && timeMinutes(slot.endTime) > timeMinutes(slot.startTime));
  const outside = [];
  const days = WEEK_DAYS.map(day => {
    const lanes = [];
    const sessions = valid.filter(slot => slot.day === day).sort((a, b) => timeMinutes(a.startTime) - timeMinutes(b.startTime));
    for (const slot of sessions) {
      const covered = WEEKLY_PERIODS.flatMap((period, index) => timeMinutes(slot.startTime) < timeMinutes(period.e)
        && timeMinutes(slot.endTime) > timeMinutes(period.s) ? [index] : []);
      if (!covered.length) { outside.push(slot); continue; }
      const first = covered[0];
      const last = covered[covered.length - 1];
      let lane = lanes.find(items => items.every(item => last < item.first || first > item.last));
      if (!lane) { lane = []; lanes.push(lane); }
      lane.push({ slot, first, last });
    }
    return { day, hasSessions: sessions.length > 0, lanes: lanes.length ? lanes : [[]] };
  });
  return { days, outside, invalidCount: slots.length - valid.length };
}
