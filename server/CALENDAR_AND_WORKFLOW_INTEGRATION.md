# Requirements 116, 117, 122 and 123

## Implementation and ownership

- **116:** Google OAuth authorization-code flow, offline consent, PKCE, one-time browser-bound state, encrypted tokens, a separate app-created Google calendar and recurring teaching-period events. Students can connect, request a resync and disconnect from Calendar synchronization. A persistent connection record tracks automatic reconciliation/retries.
- **117:** Working triggers now notify the owner of an open group swap, both owners of a completed swap, and the student receiving a slot-change, graduation-plan or exit-exam decision. Existing standard-schedule processing notifications remain. Student type and recipient account status are checked server-side. Notifications share the business transaction; failed persistence rolls back the decision/swap.
- **122:** The Coordinator's Pending work dashboard derives status/blockers from current schedules, swaps, approvals, settlement fields and requests. It never trusts manually stored User workflowStatus/blockingStep. Group by student type, request type or Advisor; search/filter and pagination apply before displaying groups. Open and completed normal swaps are included. Without a current term there are no current schedules/swaps to infer; students remain visible with an explicit initial state.
- **123:** Global processing/reopening history defaults to advising students only, with an optional selected-student filter, explicit schedule version and reopening reason, staff name/email/role and timestamps. Student details link to that student's history. The broader All recorded activity mode, search and CSV export remain available for existing audit requirements. These endpoints are read-only and limited to Coordinator/Administrator.

**Pending teammate integrations:** advising validation and review/processing/reopening endpoints (80–82), extra-hours decisions and payment/deferred/refund writes are still absent. This branch does not implement their business rules. The dashboard derives approval/settlement states when the owning services persist the shared request fields, and otherwise shows actual recorded state. Requirements 117 and 123 are not claimed as fully integrated until those write paths call the contracts below. No historical records, actions or financial transactions are invented/backfilled.

### Lifecycle owners (80–82)

Call `recordScheduleLifecycle` from `services/scheduleLifecycleEvents.js` in the same MongoDB transaction as the validated schedule transition:

```js
await recordScheduleLifecycle({ schedule, student, actor, action, reason, session });
```

Actions are `Marked Ready for Student Review`, `Schedule Processed` and `Schedule Reopened`; their persisted schedule states must respectively be `Ready for Student Review`, `Processed`, and `Draft`. The caller must increment version, enforce prerequisites/capacity/deadlines/pending requests/payment rules and provide a nonempty reopening reason. The helper writes immutable staff snapshots and a recipient-scoped student notification. It does not perform or validate the underlying scheduling transition. Automatic calendar reconciliation notices the committed schedule changes without another integration call.

### Financial/extra-hours owners

Call `notifyStudent` from `services/studentNotificationService.js` inside the transaction completing the student's own request:

```js
await notifyStudent({ studentId: request.student, event: 'payment',
  sourceId: record._id, revision: '1', message: 'Your payment was confirmed.', session });
```

Supported financial events are `extraHours`, `payment`, `deferred`, and `refund`, all restricted to active Advising Students. `sourceId` plus `revision` must identify one committed business event; reuse it for retries and change it only for a genuine new decision/transaction. Never call from a read/list handler, accept the recipient from an untrusted body, or notify before the transaction succeeds. Normal-student swap notices reveal no other student's identity. Financial-reversal requests still need their own owning workflow before a corresponding request can appear in the pending-work dashboard.

## Google OAuth setup

A normal Google account can create a Google Cloud project; no separate paid developer membership is required. Enable Google Calendar API, configure the OAuth consent screen (External / Testing for a personal project), add the intended Google test users, and create an OAuth client with application type **Web application**.

For the default local API on port 5000, register this exact authorized redirect URI:

```text
http://localhost:5000/api/calendar/google/callback
```

Set these values in the untracked `server/.env`, adapting the API port if needed:

```dotenv
GOOGLE_CLIENT_ID=your-google-web-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret
GOOGLE_REDIRECT_URI=http://localhost:5000/api/calendar/google/callback
CLIENT_URL=http://localhost:5173
CALENDAR_TOKEN_KEY=your-32-byte-base64-encryption-key
```

Generate the encryption key locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`. Keep it stable and secret; changing it makes saved credentials unreadable and requires reconnection. Never commit credentials, include them in frontend `VITE_*` settings, or paste them into chat. Production callback/client URLs must use HTTPS. Local HTTP is accepted only for localhost/127.0.0.1. The university account can be linked to a different personal Google Calendar account; the platform never asks for or stores that account's password.

The integration requests only `calendar.app.created`, allowing creation/management of its separate GUC schedule calendar. It does not request access to unrelated personal calendar events. Google apps left in Testing generally have refresh tokens that expire in seven days; reconnect when prompted. Configure a production consent/verification process with Google before a public rollout.

### Synchronization rules

The background worker starts after database connection/index initialization and checks due connections about once per minute. Only a current-term `Processed` schedule is exported, for either student type. One stable recurring event is maintained per assigned meeting, with course code/name, component type, room and offering-slot instructor when available. `Africa/Cairo` is sent explicitly to Google, and weekly recurrence counts are bounded by inclusive teaching dates, preserving wall-clock times across DST. Invalid times or missing course details fail synchronization rather than creating misleading events.

Tokens are AES-256-GCM encrypted in the private CalendarConnection field; OAuth state uses hashes, a ten-minute expiry, a one-time PKCE verifier and an HttpOnly/SameSite browser cookie. Callback checks include account activity and the login's session version. Credentials never appear in status responses, browser URLs or error logs. Unused legacy User calendar token fields are excluded from ordinary queries and are not written by this integration.

The worker compares a persisted content fingerprint (including room/instructor) with the latest records and upserts stable Google event IDs. Swap/slot/term changes are reconciled; obsolete managed events are deleted. An unprocessed/reopened schedule removes its managed events until processed again. Only IDs tracked by this connection are deleted. Missing/revoked access is reported as Reconnect Required; transient errors retry with bounded exponential backoff. Database claims prevent normal concurrent workers from doing duplicate work. Sync now forces reconciliation; importing the Express app for tests does not start background jobs.

Disconnect erases local credentials and attempts Google token revocation; previously exported events remain. Reconnecting starts a new dedicated calendar, so users can delete the old retained calendar manually. A crash after Google creates the calendar but before its ID is persisted can leave an empty extra calendar; event upserts themselves use stable IDs to recover safely from partial writes. External edits to Google events are not imported into the university system. Real Google authorization/delivery must be verified after credentials are configured; local fixtures do not establish that a live Google project is correctly configured.

## Interfaces and tests

- `GET /api/calendar`: safe connection status (students only).
- `POST /api/calendar/google/connect`: browser-bound consent URL; callback is `GET /api/calendar/google/callback`.
- `POST /api/calendar/sync`: queues a refresh; `DELETE /api/calendar`: disconnects the authenticated student's connection.
- `GET /api/workflow-dashboard`: Coordinator only, grouped summaries/rows and search/type/request/Advisor filters.
- `GET /api/schedule-audit?historyType=processing&studentId=<database-id>`: optional advising-student scope; the same filters apply to CSV export.

Run `npm run test:calendar-workflows --prefix server` for the isolated Google adapter, OAuth, calendar reconciliation, workflow derivation, recipient ownership, transactional decision/swap, and scoped history checks. Provider requests are mocked and MongoDB uses temporary replica sets. No real calendars or shared academic data are changed by these suites.

For a browser test without Google credentials, use an isolated database and replace the exported Google provider adapter **only in a temporary QA process**. Exercise a local consent fixture through the real OAuth callback and cookie flow, then inspect the captured recurring events. Production code has no mock-provider environment switch or fake consent endpoint. Verify the student calendar page, Coordinator grouping/filtering and student history link, student notification read state, and every working decision/swap flow. Missing owning workflows remain documented limitations.

Google references: [web-server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server), [Calendar scopes](https://developers.google.com/workspace/calendar/api/auth), [recurring events](https://developers.google.com/workspace/calendar/api/guides/recurringevents), [event resources](https://developers.google.com/workspace/calendar/api/v3/reference/events).

## Verification results

Browser verification used an isolated replica set and local Google consent/calendar adapter, with the production app routes, encryption, state-cookie callback and synchronization worker. A Normal Student connected through consent; the captured recurring event contained the expected course, room, instructor, Cairo timezone and bounded recurrence. A group swap was submitted and completed through the UI; both owners received notices. The worker automatically removed the old meeting and exported the new time/room with exactly one managed event. Sync now reconciled without duplicates, and Disconnect removed the local connection while retaining the existing event.

Coordinator checks covered all three grouping modes, request filtering, live changes from open to completed swaps, and removal of a decided slot-change blocker. A rejected slot request produced the owning student's decision notice; its link opened the student's request history with the response note. Global and selected-student history showed version, staff snapshots and reopening reason from lifecycle-contract fixture records. The missing lifecycle endpoints were not simulated as production features. No shared records, real Google calendars or email accounts were changed. The temporary QA server and fixtures were removed afterward.

All 120 focused calendar/workflow tests pass. The full default suite reports 485 passing and three pre-existing failures: academic-history staff access expects 200 but gets 401, seed workflow status expects `Not Started` but is absent, and account-role permissions expect 403 but get 401. These are the same baseline failures verified before this branch. The client production build and lint checks on the changed frontend files passed. Real Google authorization is deferred until the project's credentials are configured.
