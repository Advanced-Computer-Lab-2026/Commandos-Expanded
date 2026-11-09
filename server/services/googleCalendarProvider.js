const API = 'https://www.googleapis.com/calendar/v3';
export class CalendarProviderError extends Error {
  constructor(status, reconnect = false) { super('Calendar provider request failed'); this.status = status; this.reconnect = reconnect; }
}
async function request(url, options) {
  let response;
  try { response = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) }); }
  catch { throw new CalendarProviderError(503); }
  const body = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) throw new CalendarProviderError(response.status, response.status === 401 || body.error === 'invalid_grant');
  return body;
}
const tokenRequest = values => request('https://oauth2.googleapis.com/token', { method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(values) });
const api = (token, path, method, body) => request(`${API}${path}`, { method,
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });

// Fixed provider endpoints; QA substitutes this adapter in-process, never via production configuration.
export const googleCalendarProvider = {
  authorizationUrl(values) { return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams(values)}`; },
  exchange(config, code, verifier) { return tokenRequest({ client_id: config.clientId, client_secret: config.clientSecret,
    redirect_uri: config.redirectUri, grant_type: 'authorization_code', code, code_verifier: verifier }); },
  refresh(config, refreshToken) { return tokenRequest({ client_id: config.clientId, client_secret: config.clientSecret,
    grant_type: 'refresh_token', refresh_token: refreshToken }); },
  createCalendar(token) { return api(token, '/calendars', 'POST', { summary: 'GUC processed schedule', timeZone: 'Africa/Cairo' }); },
  async upsertEvent(token, calendarId, eventId, event) {
    const path = `/calendars/${encodeURIComponent(calendarId)}/events`;
    try { return await api(token, `${path}/${eventId}`, 'PUT', event); }
    catch (error) { if (error.status !== 404) throw error; }
    try { return await api(token, path, 'POST', { ...event, id: eventId }); }
    catch (error) { if (error.status !== 409) throw error; return api(token, `${path}/${eventId}`, 'PUT', event); }
  },
  async deleteEvent(token, calendarId, eventId) {
    try { await api(token, `/calendars/${encodeURIComponent(calendarId)}/events/${eventId}`, 'DELETE'); }
    catch (error) { if (![404,410].includes(error.status)) throw error; }
  },
  async revoke(token) {
    await request('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }) });
  },
};
