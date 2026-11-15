const cairoParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dayFormat = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function cairoWallTime(value) {
  if (!value) return '';
  const parts = Object.fromEntries(cairoParts.formatToParts(new Date(value)).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function cairoDeadlineISO(value, original) {
  if (original && cairoWallTime(original) === value) return original;
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new Error('Choose a complete date and a 24-hour time, such as 23:59.');
  const wall = new Date(value + ':00Z').getTime();
  let utc = wall;
  for (let index = 0; index < 4; index++) {
    const shown = new Date(cairoWallTime(utc) + ':00Z').getTime();
    utc += wall - shown;
  }
  if (!Number.isFinite(utc) || cairoWallTime(utc) !== value) throw new Error('This time is unavailable in Africa/Cairo. Choose another time.');
  return new Date(utc).toISOString();
}

export function confirmTermDate(value) {
  if (!value) return '';
  const [day, time] = value.split('T');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return '';
  const date = new Date(day + 'T00:00:00Z');
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== day) return '';
  return dayFormat.format(date) + (time ? ` at ${time} · Africa/Cairo` : '');
}

export function suggestTermIdentity(season, start) {
  if (!confirmTermDate(start)) return null;
  const year = Number(start.slice(0, 4));
  const academicStart = season === 'Winter' ? year : year - 1;
  return { name: `${season} ${year}`, academicYear: `${academicStart}/${academicStart + 1}` };
}

export function termFormErrors(values) {
  const errors = {};
  const { termStartDate: start, termEndDate: end, teachingStartDate: teachingStart, teachingEndDate: teachingEnd } = values;
  if (start && end && start >= end) errors.termEndDate = 'Term end must be after term start.';
  if (teachingStart && start && teachingStart < start) errors.teachingStartDate = 'Teaching cannot start before the term starts.';
  if (teachingStart && end && teachingStart > end) errors.teachingStartDate = 'Teaching start must be within the term.';
  if (teachingEnd && end && teachingEnd > end) errors.teachingEndDate = 'Teaching cannot end after the term ends.';
  if (teachingEnd && start && teachingEnd < start) errors.teachingEndDate = 'Teaching end must be within the term.';
  if (teachingStart && teachingEnd && teachingStart >= teachingEnd) errors.teachingEndDate = 'Teaching end must be after teaching start.';
  if (/^\d{4}\/\d{4}$/.test(values.academicYear) && Number(values.academicYear.slice(5)) !== Number(values.academicYear.slice(0, 4)) + 1) errors.academicYear = 'Use consecutive years, such as 2026/2027.';
  for (const key of ['advisingDeadline', 'normalStudentSwapDeadline']) {
    if (!values[key]) continue;
    try {
      const deadline = cairoDeadlineISO(values[key]);
      if (end && new Date(deadline) > new Date(end + 'T23:59:59.999Z')) errors[key] = 'The deadline must not be after the end of the term.';
    } catch (error) { errors[key] = error.message; }
  }
  return errors;
}
