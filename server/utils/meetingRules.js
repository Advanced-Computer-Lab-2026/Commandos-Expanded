import { ApiError } from './ApiError.js';

export const HOUR = 3600000;
export const MEETING_TIMEZONE = 'Africa/Cairo';
export const id = value => String(value?._id ?? value ?? '');
const localParts = value => Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
  timeZone: MEETING_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
}).formatToParts(value).map(part => [part.type, part.value]));

// datetime-local inputs represent university time, independently of the browser's timezone.
export function meetingDate(value, label = 'meeting time') {
  if (typeof value !== 'string') throw new ApiError(400, `Invalid ${label}.`);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::00)?$/.test(value)) {
    const expected = value.slice(0, 16), wall = new Date(`${expected}:00Z`);
    if (!Number.isFinite(+wall) || wall.toISOString().slice(0, 16) !== expected) throw new ApiError(400, `Invalid ${label}.`);
    let instant = wall;
    for (let attempt = 0; attempt < 4; attempt++) {
      const p = localParts(instant);
      const shown = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
      instant = new Date(+instant + +wall - shown);
    }
    const p = localParts(instant);
    if (`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}` !== expected) throw new ApiError(400, `This ${label} does not exist in Cairo because of daylight-saving time.`);
    return instant;
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) throw new ApiError(400, `Invalid ${label}.`);
  const civilDay = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(+civilDay) || civilDay.toISOString().slice(0, 10) !== value.slice(0, 10) || Number(value.slice(11, 13)) > 23
    || Number(value.slice(14, 16)) > 59 || Number(value.slice(17, 19)) > 59) throw new ApiError(400, `Invalid ${label}.`);
  const date = new Date(value);
  if (!Number.isFinite(+date)) throw new ApiError(400, `Invalid ${label}.`);
  return date;
}

export function meetingText(value, label, max = 2000, optional = false) {
  if (optional && (value === undefined || value === null || value === '')) return '';
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new ApiError(400, `${label} must contain 1 to ${max} characters.`);
  return value.trim();
}

export function meetingLink(value) {
  let url;
  try { url = new URL(value); } catch { throw new ApiError(400, 'Enter a valid HTTP or HTTPS meeting link.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.length > 2000) throw new ApiError(400, 'Enter a valid HTTP or HTTPS meeting link.');
  return url.href;
}

export function assertMeetingChangeAllowed(meeting, now = new Date()) {
  if (meeting.status !== 'Booked') throw new ApiError(409, 'Only a booked upcoming meeting can be cancelled or rescheduled.');
  if (+meeting.startsAt - +now <= 2 * HOUR) throw new ApiError(409, 'Meetings can only be cancelled or rescheduled more than 2 hours before they start.');
}

export function responseHoursWithoutFriday(start, end = new Date()) {
  let cursor = new Date(start), elapsed = 0;
  if (!Number.isFinite(+cursor) || !Number.isFinite(+end) || cursor >= end) return 0;
  while (cursor < end) {
    const parts = localParts(cursor), day = `${parts.year}-${parts.month}-${parts.day}`;
    const nextDay = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + 1)).toISOString().slice(0, 10);
    let boundary;
    try { boundary = meetingDate(`${nextDay}T00:00`); }
    catch { boundary = meetingDate(`${nextDay}T01:00`); } // Cairo starts summer time at midnight on Friday.
    const until = new Date(Math.min(+boundary, +end));
    if (+until <= +cursor) throw new Error('Invalid Cairo day boundary.');
    if (new Date(`${day}T12:00:00Z`).getUTCDay() !== 5) elapsed += +until - +cursor;
    cursor = until;
  }
  return elapsed / HOUR;
}
