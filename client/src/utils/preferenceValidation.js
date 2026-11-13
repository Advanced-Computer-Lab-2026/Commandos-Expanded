const dayKeys = ['preferredDays', 'avoidedDays', 'desiredDaysOff'];
const rangeKeys = ['preferredTimeRanges', 'avoidedTimeRanges'];

function minutes(value) {
  if (!/^\d{2}:\d{2}$/.test(value || '')) return null;
  const [hours, minute] = value.split(':').map(Number);
  return hours < 24 && minute < 60 ? hours * 60 + minute : null;
}

// Only contradictory choices are blocked: an avoided day may also be a day off.
export function preferenceErrors(form) {
  const errors = Object.fromEntries([...dayKeys, ...rangeKeys].map(key => [key, []]));
  for (const key of ['avoidedDays', 'desiredDaysOff']) {
    const overlap = form.preferredDays.filter(day => form[key].includes(day));
    if (!overlap.length) continue;
    const message = `${overlap.join(', ')} cannot be both preferred and ${key === 'avoidedDays' ? 'avoided' : 'a day off'}.`;
    errors.preferredDays.push(message);
    errors[key].push(message);
  }
  const validRanges = {};
  for (const key of rangeKeys) {
    validRanges[key] = [];
    form[key].forEach((range, index) => {
      const start = minutes(range.startTime), end = minutes(range.endTime);
      if (start === null || end === null || start >= end) {
        errors[key].push(`Range ${index + 1}: enter a start time earlier than the end time.`);
      } else validRanges[key].push({ start, end, index });
    });
  }
  for (const preferred of validRanges.preferredTimeRanges) {
    for (const avoided of validRanges.avoidedTimeRanges) {
      if (preferred.start < avoided.end && avoided.start < preferred.end) {
        const message = `Preferred range ${preferred.index + 1} overlaps avoided range ${avoided.index + 1}. Adjust or remove one of these ranges.`;
        errors.preferredTimeRanges.push(message);
        errors.avoidedTimeRanges.push(message);
      }
    }
  }
  return errors;
}
