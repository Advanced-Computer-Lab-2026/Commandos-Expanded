export const WEEK_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
export function timeMinutes(time) {
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [hours, minute] = time.split(':').map(Number);
  return hours * 60 + minute;
}
export function weeklyTimeline(slots = []) {
  const valid = slots.filter(slot => WEEK_DAYS.includes(slot.day) && timeMinutes(slot.startTime) !== null && timeMinutes(slot.endTime) !== null && timeMinutes(slot.endTime) > timeMinutes(slot.startTime));
  const start = Math.floor(Math.min(480, ...valid.map(slot => timeMinutes(slot.startTime))) / 60) * 60;
  const end = Math.ceil(Math.max(1080, ...valid.map(slot => timeMinutes(slot.endTime))) / 60) * 60;
  const days = WEEK_DAYS.map(day => {
    const ends = [];
    const meetings = valid.filter(slot => slot.day === day).sort((a, b) => timeMinutes(a.startTime) - timeMinutes(b.startTime)).map(slot => {
      let lane = ends.findIndex(end => end <= timeMinutes(slot.startTime));
      if (lane < 0) lane = ends.length;
      ends[lane] = timeMinutes(slot.endTime);
      return { slot, lane, left: (timeMinutes(slot.startTime) - start) / (end - start) * 100, width: (timeMinutes(slot.endTime) - timeMinutes(slot.startTime)) / (end - start) * 100 };
    });
    return { day, meetings, lanes: Math.max(1, ends.length) };
  });
  return { valid, start, end, days, hours: Array.from({ length: (end - start) / 60 }, (_, index) => start + index * 60) };
}
