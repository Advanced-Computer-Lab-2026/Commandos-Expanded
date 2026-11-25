import { createHash, randomBytes, randomUUID, createCipheriv, createDecipheriv } from 'node:crypto';
import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import CourseOffering from '../models/CourseOffering.js';
import CalendarConnection from '../models/CalendarConnection.js';
import CalendarOAuthState from '../models/CalendarOAuthState.js';
import { ApiError } from '../utils/ApiError.js';
import { googleCalendarProvider as provider } from './googleCalendarProvider.js';

export const calendarScope = 'https://www.googleapis.com/auth/calendar.app.created';
const hash = value => createHash('sha256').update(value).digest('hex');
const studentRoles = ['Normal Student','Advising Student'];
function requireStudent(actor) { if (!studentRoles.includes(actor?.role)) throw new ApiError(403, 'Only students can connect a calendar.'); }
export function calendarConfiguration() {
  const key = Buffer.from(process.env.CALENDAR_TOKEN_KEY || '', 'base64');
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, GOOGLE_REDIRECT_URI: redirectUri } = process.env;
  let url, client;
  try { url = new URL(redirectUri); client = new URL(process.env.CLIENT_URL); } catch { throw new ApiError(503, 'Google Calendar is not configured. Please contact the administrator.'); }
  const safe = u => u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost','127.0.0.1'].includes(u.hostname));
  if (!clientId || !clientSecret || key.length !== 32 || !safe(url) || !safe(client)
    || url.username || url.password || url.search || url.hash || client.username || client.password) throw new ApiError(503, 'Google Calendar is not configured. Please contact the administrator.');
  return { clientId, clientSecret, redirectUri, key, clientOrigin: client.origin, secure: url.protocol === 'https:' };
}
export function encryptCalendarSecret(value) {
  const { key } = calendarConfiguration(), iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm',key,iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64');
}
export function decryptCalendarSecret(value) {
  const bytes = Buffer.from(value,'base64'), decipher = createDecipheriv('aes-256-gcm',calendarConfiguration().key,bytes.subarray(0,12));
  decipher.setAuthTag(bytes.subarray(12,28));
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString());
}
export async function beginCalendarOAuth(actor) {
  requireStudent(actor);
  const config = calendarConfiguration(), state = randomBytes(32).toString('base64url'), cookie = randomBytes(32).toString('base64url'), verifier = randomBytes(48).toString('base64url');
  const student = await User.findById(actor._id).select('+sessionVersion').lean();
  if (!student?.isActive) throw new ApiError(401,'This account is unavailable.');
  await CalendarOAuthState.create({ stateHash: hash(state), cookieHash: hash(cookie), student: actor._id, sessionVersion: student.sessionVersion || 0,
    encryptedVerifier: encryptCalendarSecret(verifier), expiresAt: new Date(Date.now()+10*60000) });
  return { cookie, secure: config.secure, url: provider.authorizationUrl({ client_id: config.clientId, redirect_uri: config.redirectUri,
    response_type: 'code', scope: calendarScope, access_type: 'offline', prompt: 'consent', state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' }) };
}
export async function finishCalendarOAuth(query, cookie) {
  const config = calendarConfiguration();
  if (typeof query.state !== 'string' || typeof cookie !== 'string') throw new ApiError(400,'Invalid or expired calendar connection. Please connect again.');
  const state = await CalendarOAuthState.findOneAndDelete({ stateHash: hash(query.state), cookieHash: hash(cookie), expiresAt: { $gt: new Date() } }).lean();
  if (!state) throw new ApiError(400,'Invalid or expired calendar connection. Please connect again.');
  const student = await User.findById(state.student).select('role isActive +sessionVersion').lean();
  if (!student?.isActive || !studentRoles.includes(student.role) || (student.sessionVersion || 0) !== state.sessionVersion) throw new ApiError(401,'Your session changed. Sign in and connect again.');
  if (query.error || typeof query.code !== 'string' || !query.code) throw new ApiError(400,'Calendar permission was not granted.');
  const tokens = await provider.exchange(config, query.code, decryptCalendarSecret(state.encryptedVerifier));
  if (!tokens.refresh_token || !tokens.access_token || !tokens.scope?.split(' ').includes(calendarScope)) throw new ApiError(400,'Calendar permission is incomplete. Please connect again.');
  // Protect a concurrent sync/disconnect; replacing a connection always starts a new managed calendar.
  await CalendarConnection.db.transaction(async session => {
    const existing = await CalendarConnection.findOne({ student: state.student }).session(session).lean();
    if (existing?.leaseUntil > new Date()) throw new ApiError(409,'Calendar synchronization is running. Please try connecting again shortly.');
    await CalendarConnection.findOneAndUpdate({ student: state.student }, { $set: {
      encryptedTokens: encryptCalendarSecret({ ...tokens, expiresAt: Date.now() + Number(tokens.expires_in || 3600)*1000 }), revision: randomUUID(),
      status: 'Pending', nextAttemptAt: new Date(), attempts: 0, managedEvents: [],
    }, $unset: { calendarId: 1, lastFingerprint: 1, lastSyncedAt: 1, lastError: 1, leaseUntil: 1, leaseToken: 1 } }, { upsert: true, session });
  });
  return `${config.clientOrigin}/student/schedule?connected=1`;
}
export async function getCalendarStatus(actor) {
  requireStudent(actor); let configured = true;
  try { calendarConfiguration(); } catch { configured = false; }
  const connection = await CalendarConnection.findOne({ student: actor._id }).select('status lastSyncedAt lastError').lean();
  return { configured, connected: Boolean(connection), provider: 'Google Calendar', status: connection?.status || 'Disconnected',
    lastSyncedAt: connection?.lastSyncedAt || null, message: connection?.lastError || null };
}
export async function requestCalendarSync(actor) {
  requireStudent(actor);
  const updated = await CalendarConnection.updateOne({ student: actor._id, status: { $ne: 'Reconnect Required' } }, { $set: { nextAttemptAt: new Date(), lastFingerprint: null, status: 'Pending' } });
  if (!updated.matchedCount) throw new ApiError(409,'Connect or reconnect Google Calendar first.');
}
export async function disconnectCalendar(actor) {
  requireStudent(actor);
  const connection = await CalendarConnection.findOneAndDelete({ student: actor._id, $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: new Date() } }] }).select('+encryptedTokens').lean();
  if (!connection && await CalendarConnection.exists({ student: actor._id })) throw new ApiError(409,'Synchronization is running. Try disconnecting again shortly.');
  if (connection) {
    try { const tokens = decryptCalendarSecret(connection.encryptedTokens); await provider.revoke(tokens.refresh_token); } catch { /* Local credentials are already erased; never restore a disconnected account. */ }
  }
}

const weekdays = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const dateOnly = value => new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
export function calendarEvents(schedule, term, offerings = []) {
  if (!schedule || schedule.status !== 'Processed') return [];
  const start = new Date(`${dateOnly(term.teachingStartDate)}T00:00:00Z`), end = new Date(`${dateOnly(term.teachingEndDate)}T00:00:00Z`);
  if (!Number.isFinite(+start) || !Number.isFinite(+end) || end < start) throw new Error('Invalid teaching period');
  const events = schedule.assignedSlots.map(slot => {
    const day = weekdays.indexOf(slot.day);
    if (day < 0 || !/^\d{2}:\d{2}$/.test(slot.startTime) || !/^\d{2}:\d{2}$/.test(slot.endTime)
      || slot.startTime >= slot.endTime || ![slot.startTime,slot.endTime].every(t => Number(t.slice(0,2)) < 24 && Number(t.slice(3)) < 60)) throw new Error('Invalid schedule meeting');
    const first = new Date(+start + ((day-start.getUTCDay()+7)%7)*86400000);
    if (first > end) return null;
    const selected = schedule.selectedCourses.find(c => String(c.course?._id || c.course) === String(slot.course?._id || slot.course));
    const course = selected?.course;
    const code = selected?.courseCode || course?.code, name = selected?.courseName || course?.name;
    if (!code || !name) throw new Error('Missing course details');
    const offering = offerings.find(o => String(o._id) === String(slot.courseOffering));
    const instructor = offering?.slots?.find(s => String(s._id) === String(slot.slotId))?.instructor;
    const date = first.toISOString().slice(0,10);
    const body = { summary: `${code} ${name} — ${slot.componentType}`, location: slot.room || '',
      description: `${code}: ${name}\nSlot type: ${slot.componentType}${instructor ? `\nInstructor: ${instructor}` : ''}`,
      start: { dateTime: `${date}T${slot.startTime}:00`, timeZone: 'Africa/Cairo' }, end: { dateTime: `${date}T${slot.endTime}:00`, timeZone: 'Africa/Cairo' },
      recurrence: [`RRULE:FREQ=WEEKLY;COUNT=${Math.floor((+end-+first)/(7*86400000))+1}`] };
    const eventId = hash(`${schedule.student}:${schedule.term}:${slot.courseOffering}:${slot.slotId}:${slot.componentType}`);
    return { eventId, hash: hash(JSON.stringify(body)), body };
  }).filter(Boolean);
  if (new Set(events.map(e => e.eventId)).size !== events.length) throw new Error('Duplicate schedule meetings');
  return events.sort((a,b) => a.eventId.localeCompare(b.eventId));
}

export async function runCalendarSyncJobs(now = new Date()) {
  const candidates = await CalendarConnection.find({ status: { $ne: 'Reconnect Required' }, nextAttemptAt: { $lte: now } }).select('_id').lean();
  for (const candidate of candidates) {
    const leaseToken = randomUUID();
    const connection = await CalendarConnection.findOneAndUpdate({ _id: candidate._id, $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: now } }] },
      { $set: { leaseToken, leaseUntil: new Date(now.getTime()+10*60000) } }, { returnDocument: 'after' }).select('+encryptedTokens').lean();
    if (!connection) continue;
    const selector = { _id: connection._id, revision: connection.revision, leaseToken };
    try {
      const student = await User.findById(connection.student).select('role isActive').lean();
      if (!student?.isActive || !studentRoles.includes(student.role)) throw new Error('Account unavailable');
      const term = await AcademicTerm.findOne({ isCurrent: true }).lean();
      const schedule = term ? await Schedule.findOne({ student: connection.student, term: term._id }).populate('selectedCourses.course','code name').lean() : null;
      const offerings = schedule ? await CourseOffering.find({ _id: { $in: schedule.assignedSlots.map(s => s.courseOffering) } }).select('slots.instructor slots._id').lean() : [];
      const events = schedule?.status === 'Processed' ? calendarEvents(schedule,term,offerings) : [];
      const fingerprint = hash(JSON.stringify(events));
      if (connection.lastFingerprint !== fingerprint) {
        let tokens = decryptCalendarSecret(connection.encryptedTokens);
        if (!tokens.expiresAt || tokens.expiresAt <= Date.now()+60000) {
          const refreshed = await provider.refresh(calendarConfiguration(),tokens.refresh_token);
          if (!refreshed.access_token) throw new Error('Missing access token');
          tokens = { ...tokens,...refreshed,expiresAt: Date.now()+Number(refreshed.expires_in || 3600)*1000 };
          await CalendarConnection.updateOne(selector,{ $set: { encryptedTokens: encryptCalendarSecret(tokens) } });
        }
        let calendarId = connection.calendarId;
        if (!calendarId && events.length) {
          calendarId = (await provider.createCalendar(tokens.access_token)).id;
          if (!calendarId) throw new Error('Missing calendar id');
          await CalendarConnection.updateOne(selector,{ $set: { calendarId } });
        }
        const previous = new Map((connection.managedEvents || []).map(e => [e.eventId,e.hash]));
        for (const event of events) if (!connection.lastFingerprint || previous.get(event.eventId) !== event.hash) await provider.upsertEvent(tokens.access_token,calendarId,event.eventId,event.body);
        for (const event of connection.managedEvents || []) if (!events.some(e => e.eventId === event.eventId)) await provider.deleteEvent(tokens.access_token,calendarId,event.eventId);
        await CalendarConnection.updateOne(selector,{ $set: { managedEvents: events.map(({eventId,hash}) => ({eventId,hash})), lastFingerprint: fingerprint } });
      }
      await CalendarConnection.updateOne(selector,{ $set: { status: 'Synced', lastSyncedAt: now, attempts: 0, nextAttemptAt: new Date(now.getTime()+60000) }, $unset: { leaseToken: 1, leaseUntil: 1, lastError: 1 } });
    } catch (error) {
      await CalendarConnection.updateOne(selector,{ $set: { status: error.reconnect ? 'Reconnect Required' : 'Retrying', attempts: connection.attempts+1,
        nextAttemptAt: new Date(now.getTime()+Math.min(60,2 ** Math.min(connection.attempts,6))*60000),
        lastError: error.reconnect ? 'Google access expired or was revoked. Reconnect your calendar.' : 'Synchronization could not complete. It will retry automatically.' }, $unset: { leaseToken: 1, leaseUntil: 1 } });
    }
  }
}
