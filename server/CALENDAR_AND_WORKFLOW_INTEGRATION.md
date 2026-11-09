# Requirements 116, 117, 122 and 123

## Implementation and ownership

- **116:** Google OAuth authorization-code flow, offline consent, PKCE, one-time browser-bound state, encrypted tokens, a separate app-created Google calendar and recurring teaching-period events. Students can connect, request a resync and disconnect from Calendar synchronization. A persistent connection record tracks automatic reconciliation/retries.
- **117:** Working triggers notify the owner of an open group swap, both owners of a completed swap, and the student receiving a slot-change, graduation-plan, exit-exam or extra-hours decision. Successful wallet and sandbox payments create payment confirmations; deferrals create amount-due notices, not paid receipts. Failed/cancelled payments and choosing Pay Now do not create success notices. Student type and recipient account status are checked server-side. Notifications share the business transaction; failed persistence rolls back the action.
- **122:** The Coordinator's Pending work dashboard derives status/blockers from current schedules, swaps, approvals, settlement fields and requests. It never trusts manually stored User workflowStatus/blockingStep. Group by student type, request type or Advisor; search/filter and pagination apply before displaying groups. Open and completed normal swaps are included. Without a current term there are no current schedules/swaps to infer; students remain visible with an explicit initial state.
- **123:** Global processing/reopening history defaults to advising students only, with an optional selected-student filter, explicit schedule version and reopening reason, staff name/email/role and timestamps. Student details link to that student's history. The broader All recorded activity mode, search and CSV export remain available for existing audit requirements. These endpoints are read-only and limited to Coordinator/Administrator.

**Current integration status (2026-11-10):** the real 80–82 lifecycle endpoints and direct 102 reversal action are integrated with notifications/history. This bugfix mounts validation, corrects reopened visibility, preserves seat ownership and resolves completed settlement blockers. The student-owned pending reversal flow now notifies coordinators, appears in Pending work and blocks processing until decided; see [ownership and interfaces](NOTIFICATION_WORKFLOWS.md#120-coordinator-action-notifications). Hosted Paymob test checkout verifies signed callbacks; see [payment setup](PAYMENT_SANDBOX_SETUP.md). Live Google consent, real SMTP and real Paymob sandbox delivery remain external configuration checks; 118 also needs authoritative semester-tagged probation data.

### Historical dependency integration (2026-11-09)

The branch starts from `origin/main` at `1d072d2`, including payment/deferral requirements 90–92 (`e2be857`). It cherry-picks teammate commits `28d9c57` (server extra-hours workflows for 83/87), `13994de` (API client) and `56c0427` (coordinator queue) from `origin/Advising-Features`. These are dependency commits, retaining their original authorship; they are not a merge into main or a claim that the teammate's entire branch is complete.

Extra-hours submission now notifies active Coordinators with a link to `/coordinator/extra-hours-requests`, also used by Pending work. Approval/rejection notifies only the owning student. Payment/deferral notices open the existing `/student/extra-hours-payment` page. Pay Now is shown as awaiting payment completion in the derived dashboard blocker. Duplicate decisions, repeated settlements and callback retries do not create another committed success notice. Notification persistence is part of each request, decision or settlement transaction.

The imported older settlement endpoint delegates to the existing financial service for Wallet and Deferred Installment. Only the owning Advising Student can settle; staff cannot pay on behalf of another account. Gateway settlement requires the verified hosted checkout flow. The callback normalizes its stored request ObjectId before the existing string ID validation. These integration changes prevent a parallel settlement path from bypassing course activation, receipts and notifications.

Requirement 119 now also notifies the student's currently assigned active Advisor on slot-change submission and withdrawal. Submission and withdrawal each have an event key and share their workflow's transaction; a reassigned student's withdrawal reaches the current Advisor, not the previous recipient. Unassigned/inactive advisors are skipped. The notifications open `/advisor/slot-changes`. Existing requests are not backfilled.

The following earlier blockers have now been resolved on main:

| Dependency | Current connection |
| --- | --- |
| 80: mark an advising schedule ready for review | Real review-ready notification (117), student visibility and dashboard state (122). |
| 81: process an advising schedule | Real processing notice (117), automatic history (123), calendar export (116) and exclusion from reminders (121). |
| 82: reopen an advising schedule | Reopening notice (117), automatic history/reason (123), calendar removal (116), hidden student details and a derived Reopened state (122). |
| 102: financial reversal | Student refund notice (117), deferred cancellation without wallet credit, and removal of completed settlement blockers (122). A separate pending request for 120 is unspecified. |

The previously imported submission UI and other advising screens are now also present on main. The initial cherry-pick history above explains the dependency commits; it does not describe the current feature gaps.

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

Supported financial events are `extraHours`, `payment`, `deferred`, and `refund`, all restricted to active Advising Students and integrated into their business transactions, including 102. `sourceId` plus `revision` identifies one committed event; reuse it for retries and change it only for a genuine new decision/transaction. Never call from a read/list handler, accept an untrusted recipient, or notify before the transaction succeeds. Normal-student swap notices reveal no other student's identity. A separate pending financial-reversal request still needs defined ownership before its notification or dashboard row can be added.

Requirements 91 and 102 explicitly combine a sandbox gateway with paid refunds to the student's wallet. A sandbox gateway receipt is therefore eligible for the same one-time refund rules as a wallet receipt; rejecting all sandbox refunds would contradict the workbook. The development-only Reset action is separate: it credits no wallet, releases only reserved seats for its own courses, recalculates the standard allowance and remaining approved coverage, and refuses processed/reopened or changed/protected course additions. A closed refund/cancellation with inactive hours no longer blocks processing or appears as an unresolved payment; inconsistent activation still blocks it.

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

## Current audit verification (2026-11-10)

The original requirements workbook, Functional Requirements sheet, was checked directly: 80–82 are rows 81–83, 91 is row 92, 96 is row 97, 102 is row 103 and 116–123 are rows 117–124. The workbook requires sandbox payments and paid refunds to the wallet; sandbox refunds are not automatically a defect. It does not name a submitter for the pending reversal request mentioned by 120. No new submission/approval workflow was inferred.

Confirmed and corrected issues:

- The client called `/api/schedule-validation`, but the existing router was not mounted in the application. Validation and mark-ready requests could return 404. It is now mounted with its existing authentication and role checks.
- A reopened Draft exposed registered courses before the next ready-for-review transition. Reopened records (including legacy Reopened status and Draft records with processing/reopening metadata) now remain hidden through student course and timetable APIs; initial draft course registration visibility is preserved.
- Pending work lost the Reopened display state because 82 correctly persists Draft. The display is now derived from Draft plus the recorded reopening reason, including the student directory projection.
- Closed approved refunds/cancellations were aggregated differently by the dashboard and processing action. Both now share settlement-blocker rules: inactive closed settlements are resolved; inconsistent activation still blocks processing.
- Development sandbox reset now refuses processed/reopened or protected/changed additions and recalculates the canonical hour budget while preserving other activated approvals. Seat release and reset remain atomic. It never credits the wallet.

`calendarWorkflows.test.js` now drives the real 80–82 HTTP endpoints through ready, process, reopen, ready and process again. It checks student visibility, recipient-only notifications, scoped/global history versions and staff snapshots, stable calendar event export/removal/recreation, unchanged seat counts and reminders only while open. Separate failure-injection tests prove that each of the three transitions rolls back schedule, student workflow, history and notices if notification persistence fails.

Focused verification: **164/164 passing**, using:

```powershell
cd server
node --test tests/availableNotificationIntegrations.test.js tests/calendarWorkflows.test.js tests/notifications.test.js tests/advisorManagement.test.js tests/slotChangeAdjudication.test.js tests/notificationJobs.test.js tests/scheduleViewer.test.js
```

The broader safe inventory reports **650 tests: 646 pass, 4 fail**. The same four failures reproduce on an untouched export of `origin/main` at `dcb2d1c`: academic-history access expects 200 but receives 401; offering-cohort-conflict setup expects 201 but receives 400 for missing slot major; users-only seed expects a stored Not Started workflow status but receives none; account-role access expects 403 but receives 401. No production conclusion is drawn merely from these failing test expectations. The two configured-database integration suites (`admin.integration` and `seed.integration`) were excluded to avoid modifying shared data. All other test files ran against temporary databases or mocks. No new browser, live Google consent or real SMTP verification is claimed for this audit.

Requirement 118 still requires the academic source to supply completed-semester probation count and assessment term; this audit does not invent a grade-to-standing calculation. The subsequent fix chooses the owning student as reversal submitter and adds the complete pending/review flow. Earlier test counts and missing-flow statements below describe historical snapshots; the final verification is recorded in [Sprint 2 fixes](SPRINT2_ADVISING_FIXES.md).

## Historical verification results (before lifecycle/reversal dependencies landed)

Browser verification used an isolated replica set and local Google consent/calendar adapter, with the production app routes, encryption, state-cookie callback and synchronization worker. A Normal Student connected through consent; the captured recurring event contained the expected course, room, instructor, Cairo timezone and bounded recurrence. A group swap was submitted and completed through the UI; both owners received notices. The worker automatically removed the old meeting and exported the new time/room with exactly one managed event. Sync now reconciled without duplicates, and Disconnect removed the local connection while retaining the existing event.

Coordinator checks covered all three grouping modes, request filtering, live changes from open to completed swaps, and removal of a decided slot-change blocker. A rejected slot request produced the owning student's decision notice; its link opened the student's request history with the response note. Global and selected-student history showed version, staff snapshots and reopening reason from lifecycle-contract fixture records. The missing lifecycle endpoints were not simulated as production features. No shared records, real Google calendars or email accounts were changed. The temporary QA server and fixtures were removed afterward.

All 120 focused calendar/workflow tests pass. The full default suite reports 485 passing and three pre-existing failures: academic-history staff access expects 200 but gets 401, seed workflow status expects `Not Started` but is absent, and account-role permissions expect 403 but get 401. These are the same baseline failures verified before this branch. The client production build and lint checks on the changed frontend files passed. Real Google authorization is deferred until the project's credentials are configured.

### Follow-up integration verification (2026-11-09)

Run `npm run test:available-notifications` in `server`, or run its `node --test` command from `package.json` when npm is unavailable. The suite covers coordinator submission notices, student approval/rejection notices, wallet/payment-choice/deferral behavior, recipient-only read access, notification failure rollback, transaction retry, racing decisions/withdrawal and advisor slot-change submission/withdrawal notifications. Tests use isolated replica sets; no real provider payments, emails or calendar writes occur.

The default server suite reports **509 tests: 503 pass, six fail**. All six failures reproduce in a clean temporary export of the starting `origin/main` (`1d072d2`): academic-history access, seed workflow status, account-role access, and three draft/reopened timetable visibility assertions in `scheduleViewer.test.js`. The last three are present in the newly updated main baseline; they were not introduced by this branch. Changed frontend files pass ESLint and the client production build passes.

Browser checks used disposable accounts and a temporary replica set with the built client and real API routes. A coordinator followed an extra-hours notification to the new queue and approved two requests. The owning student followed the decision notice to Extra-hours payment, chose Pay Now, paid from the test wallet and deferred the second request. The bell displayed the wallet receipt reference and a separate amount-due deferral notice; clicking notices and Mark all read persisted read status. The temporary QA process was stopped and its helper removed. The local sandbox simulates gateway outcomes without an external payment provider.

Merge follow-up: `origin/main` advanced to `94a0955` with the teammate's full advising/extra-hours branch before these integrations were merged. Its advisor request modal and student screens are now included on main. Duplicate-file conflicts retain the tested notification integrations, and the duplicate coordinator route was removed. The merged result passes all 128 focused tests, the production client build and lint on the resolved frontend files. The newly fetched Mario commit `903d5ef` covers 70–73 and 75–78; it does not implement the remaining 80–82 or 102 integration dependencies.
