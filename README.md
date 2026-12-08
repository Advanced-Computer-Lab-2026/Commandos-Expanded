# Commandos Expanded — GUC University Schedule Management System

A MERN application for university timetables, academic advising, graduation planning and extra-hours settlement at the German University in Cairo. It provides workspaces for **Normal Students, Advising Students, Advisors, Coordinators and Administrators**.

This README follows section 6.3.3 of the course brief and its linked [README template](https://www.mygreatlearning.com/blog/readme-file/). It describes the integrated Sprint 2 implementation; it does not claim that every requirement has passed evaluation.

## Contents

- [Motivation](#motivation)
- [Build Status](#build-status)
- [Code Style](#code-style)
- [Screenshots](#screenshots)
- [Tech / Framework Used](#tech--framework-used)
- [Features](#features)
- [Code Examples](#code-examples)
- [Installation](#installation)
- [API References](#api-references)
- [Tests](#tests)
- [How to Use](#how-to-use)
- [Contribute](#contribute)
- [Credits](#credits)
- [License](#license)

## Motivation

Students need a clear view of their schedules and outstanding requests. Advisors need academic history, eligibility checks and a shared timetable builder. Coordinators need to assign advisors, decide requests and identify blocked schedules. Administrators maintain the academic calendar, catalogue, offerings and accounts that these workflows depend on.

Commandos Expanded brings these responsibilities into one system. Server-side validation, transactions and automatic history help preserve consistent academic and financial records as schedules change.

## Build Status

**Integrated Sprint 2 development build. Reviewed on 26 November 2026 against main `65ad556`.** Results below were obtained before this documentation-only update using Node.js 24.22.3 and installed dependencies. They are a dated local snapshot, not CI badges or a complete acceptance audit.

| Check | Result |
| --- | --- |
| Default server suite (`npm test --prefix server`) | **689 tests: 677 passed, 12 failed**, none skipped |
| Additional slot-change, graduation-governance and term-replication suites | **77 tests passed**, none failed or skipped |
| Client production build | Passed; Vite reports a JavaScript chunk larger than 500 kB |
| Client ESLint | **19 errors**, zero warnings; the lint command currently fails |
| Browser documentation check | Development UI opened and screenshots captured; not a complete regression test |
| Live integrations | Google OAuth, SMTP delivery and Stripe test payments require provider configuration and separate end-to-end verification |

The npm checks above were executed through their equivalent Node entry points because npm was not available on this machine's shell PATH. Install Node.js with npm to use the documented commands normally.

### Known issues and limitations

- **Five lifecycle tests fail** in [calendarWorkflows.test.js](server/tests/calendarWorkflows.test.js). Readiness returns `409` before the expected processing/rollback paths; one response identifies an incomplete lecture-slot fixture. These failures prevent claiming that the complete lifecycle regression suite is green.
- **Six offering tests fail** across [offeringCapacityImport.test.js](server/tests/offeringCapacityImport.test.js), [offeringReferenceGuards.test.js](server/tests/offeringReferenceGuards.test.js), [offeringSlotValidation.test.js](server/tests/offeringSlotValidation.test.js) and [slotMajor.test.js](server/tests/slotMajor.test.js). Failures include rejected create/update operations and fixtures outside the current five teaching slots. Test expectations and current validation need reconciliation; this README does not establish which side is correct in every case.
- **One presentation test fails** in [uiPresentation.test.js](server/tests/uiPresentation.test.js): the application returns `View Transcript`, while the test expects `Transcript`.
- **Lint remains failing.** Errors include unused declarations and a CommonJS `require` in `client/test-proxy.js`. No application code was changed to hide failures.
- **Academic data is required.** The probation-email job consumes supplied consecutive-probation counts and completed assessment-term references; it does not calculate academic standing from grades. Missing assessment references are skipped. See [notification workflows](server/NOTIFICATION_WORKFLOWS.md).
- **Transactions require MongoDB Atlas or a replica set.** Standalone MongoDB cannot support transaction-dependent assignment, decision, settlement and history workflows.
- **External integrations have boundaries.** Calendar sync exports processed schedules to Google; Google edits are not imported. Disconnecting retains exported events. SMTP acceptance cannot guarantee exactly-once email delivery after a crash. Stripe uses test mode; approved financial reversals credit the application's wallet rather than refunding a Stripe card transaction.
- **Development fixtures are not a university data feed.** Account seeding does not supply a complete catalogue, history or all evaluation scenarios. Historical evaluation guides describe datasets that may since have changed.
- JWTs are stored in browser local storage. Logout removes the local session; password reset and account-status checks provide separate server-side revocation controls. Production hosting, a comprehensive accessibility audit and the repository-wide license decision remain team work.

Historical verification counts in linked implementation notes belong to those changes and do not replace the current results above.

## Code Style

Both applications use JavaScript ES modules. React components use `PascalCase`; functions and variables use `camelCase`; constants commonly use `UPPER_SNAKE_CASE`. Match surrounding formatting: the repository has ESLint but no single enforced formatter.

The server separates routes, controllers, services, Mongoose models and validation utilities. Keep authorization and academic rules on the server, use existing error handlers, and pass MongoDB sessions through related transactional writes. The client separates role workspaces, reusable components, API adapters and presentation utilities.

```text
Commandos-Expanded/
├── client/src/          React pages, components, routing, API clients and styles
├── server/
│   ├── controllers/    HTTP request/response handlers
│   ├── models/         MongoDB schemas and indexes
│   ├── routes/         API endpoints and authorization middleware
│   ├── services/       Academic, workflow and integration logic
│   ├── tests/          Node test runner suites and isolated fixtures
│   └── scripts/        Seed, evaluation and maintenance tools
└── assets/readme/      Application screenshots
```

## Screenshots

These screenshots show the running November 2026 UI with fictional development data. Names, dates and statuses are examples, not production records. Browsing did not submit academic decisions, alter schedules or initiate payments. Images document visible pages, not proof of every requirement.

### 1. GUC account sign-in

![GUC account sign-in](assets/readme/2026-11-login.png)

### 2. Coordinator student directory

![Coordinator student directory with filters](assets/readme/2026-11-student-directory.png)

### 3. Coordinator review queue — pending work

![Derived workflow statuses and blocking steps](assets/readme/2026-11-review-queue.png)

### 4. Student details and staff actions

![Student details and staff workflow entry points](assets/readme/2026-11-student-details.png)

### 5. Automatic schedule audit history

![Schedule audit history and filters](assets/readme/2026-11-schedule-audit.png)

### 6. Administrator academic terms

![Administrator academic term management](assets/readme/2026-11-academic-terms.png)

### 7. Administrator course offerings

![Administrator course offerings workspace](assets/readme/2026-11-course-offerings.png)

## Tech / Framework Used

| Technology | Use |
| --- | --- |
| MongoDB and Mongoose 9 | Academic records, schedules, requests, transactions and job state |
| Express 5 and Node.js | REST API, authorization, business rules and background jobs |
| React 19 and React Router 7 | Five role-specific workspaces and protected navigation |
| Vite 8, CSS and Lucide React | Client development/build tools, styling and icons |
| Axios | Client HTTP requests |
| bcryptjs and jsonwebtoken | Password hashing and JWT authentication |
| Nodemailer | Password-reset, advisor and probation emails |
| multer and csv-parser | File upload and catalogue CSV handling |
| PDFKit | Transcript and financial-document generation |
| Google Calendar OAuth/API | Calendar connections and recurring schedule events |
| Stripe Checkout and webhooks | Hosted test card payments; direct REST integration, no Stripe npm SDK |
| Node built-in test runner and mongodb-memory-server | Tests with temporary MongoDB fixtures/replica sets |
| ESLint, Git and concurrently | Static checks, collaboration and running client/server together |

Exact dependency versions are recorded in the root, server and client lockfiles.

## Features

These capabilities are exposed by the integrated code. Availability depends on role, ownership, current term, deadlines, academic eligibility and workflow state. Requirement numbers identify selected workbook areas; this table groups features rather than awarding requirement credit.

| Area | Implemented capabilities |
| --- | --- |
| Accounts and profiles | Existing-account login for five roles, domain validation, session restoration, OTP password reset, profiles and administrator activation/deactivation. No public sign-up. |
| Academic administration | Terms, seasons, deadlines and teaching periods; catalogue and CSV preview/import; offerings, eligibility groups, instructors, rooms, slots, capacity and term replication. |
| Staff directories and assignments | Student search, filters and details; advisor roster management; coordinator advisor assignment/reassignment with transactional activity and notification writes. |
| Advising meetings | Advisor office hours, 30-minute default appointments, one upcoming booking per advising student, cancellation/rescheduling, attendance, internal student-profile notes and coordinator oversight of capacity, repeated absences and unanswered conversations. |
| Standard schedules (28–30) | Coordinator templates, group destinations, offering-slot selection, publication and assignment controls. |
| Normal Student scheduling | Assigned schedules, weekly timetable, eligible group discovery, open swap requests, completion and withdrawal under eligibility/capacity checks. |
| Academic history (54–56) | Advising-student history, completed/current/remaining courses, attended-year transcripts and PDFs; permitted staff can open student academic records. |
| Advising preparation | Preferences, academic overview, mandatory courses/removal requests, course selection and draft timetable editing. Bachelor Project eligibility and accompanying-course rules are checked on the server. |
| Advising lifecycle (80–82) | Draft validation, readiness for review, slot-change submission/withdrawal and adjudication, processing and reopening with a reason. Processing checks requests, settlement and schedule validity. |
| Extra hours (83–87) | Advisor assessment/submission, course-level quotes, coordinator details/filtering and approval/rejection with notes and revalidation. Approval alone does not activate courses. |
| Financial workflows | Wallet and Stripe test payments, retries/reconciliation, installment deferral, receipts/deferred-charge documents, student reversal requests and authorized staff decisions/exports. Settlement applies approved courses transactionally. |
| Graduation planning and exit exams | Advisor drafts, season/course allocation, submission and coordinator decisions; student accepted-plan visibility; eligible exit-exam requests and decisions. |
| Google Calendar (116) | Student OAuth connection, encrypted tokens, recurring processed-schedule events in `Africa/Cairo`, reconciliation and disconnect. No calendar password is requested or stored. |
| Notifications (117, 119, 120) | Recipient-scoped bell/list, unread counts, polling and mark-as-read; student decisions, advisor assignment/slot-change events and coordinator actionable-request notifications. |
| Warning email and reminders (118, 121) | Completed-assessment probation warnings with persisted retries/deduplication; seven-day/final-day reminders for assigned open advising schedules. Students without schedules are excluded. |
| Pending work (122) | Coordinator **Review queue**, grouped by student type, request type or Advisor; derived status, blocking step and outstanding requests, including normal-student swaps. Derived status cannot be manually overwritten. |
| Automatic history (123) | Coordinator/Administrator **Schedule audit**: processing/reopening entries, student/version, staff identity/role, timestamps, reopening reason, filters and CSV; student-scoped history from staff details. |

### Important workflow rules

- Staff use `@guc.edu.eg`; students use `@student.guc.edu.eg`. Access also checks account and advisor-roster status.
- Meetings use Cairo time. Advisors publish rooms or enter their own HTTP/HTTPS meeting links from any provider. Booked students can open the link from their appointment. Booking, rescheduling and link-change notifications include the room or link; cancellation notifications mark the appointment cancelled. Booking and rescheduling reserve slots transactionally. Cancellation/rescheduling closes two hours before the meeting.
- Students cannot read internal advising notes. The currently assigned Advisor can read all of a student's notes, add notes and edit only their own. Reassignment revokes the former Advisor's access; Coordinators can read every student's notes and conversations, without editing another person's notes.
- Meeting reminders run 24 hours and one hour before appointments through the existing background worker. In-app reminders remain available when email fails. Email obeys `EMAIL_RECIPIENT_ALLOWLIST`; fake test recipients are never automatically enabled. The backend must be running for reminders to execute.
- Coordinator meeting oversight flags three missed meetings in the current academic term and student messages awaiting an Advisor reply for at least 48 elapsed hours excluding Fridays in Cairo. Saturdays count; reading or receiving a follow-up message does not reset the reply clock.
- Saving a private draft does not process it. Reopening requires a reason and hides student schedule details until review-ready again.
- Extra-hours quotes use the **actual selected-course load**. Remaining ordinary/activated allowance is consumed in selection order; only excess hours are charged. Already registered courses are excluded/rejected. Bachelor Project accompanying courses retain their specific full-course extra-hours rule.
- Non-graduating extra-hours limits use standard allowance plus three within 34 hours. The 34-hour one-year-graduation exception requires evidence. Server-derived rates distinguish new/repeated courses; approval and settlement recheck eligibility and coverage.
- Successful payment or confirmed deferral can create a missing advising draft and add approved courses in one transaction. Failed/cancelled payments do not create it; processed schedules require reopening first.
- Bell notifications normally refresh every 60 seconds. New notifications are not historically backfilled. Reminder windows and probation assessment ownership are explained in the guides below.

Detailed guides: [calendar, pending work and history](server/CALENDAR_AND_WORKFLOW_INTEGRATION.md), [notification jobs](server/NOTIFICATION_WORKFLOWS.md), [advising fixes](server/SPRINT2_ADVISING_FIXES.md), [review fixes](server/SPRINT2_REVIEW_FIXES.md), [Stripe test setup](server/PAYMENT_SANDBOX_SETUP.md).

## Code Examples

These five complete functions are copied from the reviewed source. Imports, constants and surrounding module context are omitted; follow the source links for the complete modules.

### 1. Validate role-specific GUC identities

Source: [authIdentity.js](server/utils/authIdentity.js). `STUDENT_ROLES` and `STAFF_ROLES` are defined in that module.

```js
export function hasValidLoginIdentity(user) {
  const domain = STUDENT_ROLES.has(user.role) ? 'student.guc.edu.eg'
    : STAFF_ROLES.has(user.role) ? 'guc.edu.eg' : null;
  if (!domain || typeof user.email !== 'string') return false;
  const parts = user.email.toLowerCase().split('@');
  if (parts.length !== 2) return false;
  const [local, actualDomain] = parts;
  // Validate local part contains only allowed characters
  if (!/^[a-z0-9._%+-]+$/i.test(local)) return false;
  return actualDomain === domain;
}
```

### 2. Return a safe session response

Source: [authIdentity.js](server/utils/authIdentity.js). This excludes password hashes and internal academic/payment fields.

```js
export function sessionUser(user) {
  return { _id: user._id, fullName: user.fullName, email: user.email, role: user.role, isActive: user.isActive };
}
```

### 3. Restrict an API route by role

Source: [roles.js](server/middleware/roles.js). Authentication middleware supplies `req.user`; `ApiError` is imported by the module.

```js
export const role = (...allowed) => (req, res, next) => {
  if (!req.user) return next(new ApiError(401, 'Authentication required'));
  if (!allowed.includes(req.user.role)) {
    console.log(`[PERMISSION DENIED] User: ${req.user.email} (Role: ${req.user.role}) tried to access ${req.originalUrl}. Required roles: [${allowed.join(', ')}]`);
    return next(new ApiError(403, 'You do not have access to this resource'));
  }
  next();
};
```

### 4. Derive registered-course identity and hours

Source: [extraHoursQuote.js](server/utils/extraHoursQuote.js). `referenceId` and `normalizeOfferingCode` are imported utilities.

```js
export function registeredCourseState(schedule, catalogue = []) {
  const byId = new Map(catalogue.map(course => [referenceId(course), course]));
  const courses = schedule?.selectedCourses || [];
  return {
    courses,
    ids: new Set(courses.map(row => referenceId(row.course)).filter(Boolean)),
    codes: new Set(courses.map(row => normalizeOfferingCode(row.courseCode || byId.get(referenceId(row.course))?.code)).filter(Boolean)),
    hours: courses.reduce((sum, row) => sum + Number(row.creditHours), 0),
  };
}
```

### 5. Apply allowance before pricing extra hours

Source: [extraHoursQuote.js](server/utils/extraHoursQuote.js). Course selection order determines where unused allowance is applied.

```js
export function quoteAdditionalCourses(items, unusedAllowance) {
  // Apply unused allowance in selection order, without proportionally splitting
  // hours between courses. Whole-credit inputs produce whole extra-credit hours.
  let remaining = Math.max(0, unusedAllowance);
  const round = value => Math.round(value * 1e6) / 1e6;
  return items.map(item => {
    const ordinaryCreditHours = Math.min(remaining, item.creditHours);
    remaining = round(remaining - ordinaryCreditHours);
    const extraCreditHours = round(item.creditHours - ordinaryCreditHours);
    return { ...item, ordinaryCreditHours, extraCreditHours, subtotal:Math.round(extraCreditHours * item.pricePerHour * 100) / 100 };
  });
}
```

For transactional writes, see [assignAdvisor](server/services/advisorManagementService.js): assignment, activity history and the new advisor's notification commit together; unchanged/conflicting assignments return `409`.

## Installation

### 1. Prerequisites

- Git and Node.js **with npm**. Vite 8 requires Node 20.19+ in the 20.x line or 22.12+ in newer supported lines; check package engine requirements when choosing a version.
- MongoDB Atlas or an initialized local replica set. Use a dedicated development database with an explicit database name.
- A browser. SMTP, Google OAuth and Stripe test credentials are needed when exercising those integrations.

On Windows, open a new PowerShell window after installing Node, then check `node --version` and `npm --version`. If either is unrecognized, fix Node installation/PATH first. Machine-specific Codex runtime paths are not project prerequisites.

### 2. Clone and install

```sh
git clone https://github.com/Advanced-Computer-Lab-2026/Commandos-Expanded.git
cd Commandos-Expanded
npm ci
npm ci --prefix server
npm ci --prefix client
```

Install all three dependency sets: root supplies `concurrently`; server and client have separate lockfiles. `npm run install:all` is an alternative using `npm install`.

### 3. Configure the API

Create ignored `server/.env`:

```dotenv
MONGO_URI=mongodb://127.0.0.1:27017/commandos_dev?replicaSet=rs0
JWT_SECRET=replace-with-a-private-random-secret
PORT=5000
CLIENT_URL=http://localhost:5173
```

The URI assumes an already initialized replica set named `rs0`; it does not initialize MongoDB. Alternatively, supply an authorized Atlas URI and configure its network access. Run the API from `server` or use the root scripts so dotenv loads the right file.

For password-reset and probation delivery, add provider-authorized values:

```dotenv
SMTP_HOST=your-smtp-host
SMTP_PORT=587
SMTP_USER=your-smtp-user
SMTP_PASS=your-smtp-password
MAIL_FROM=GUC Advising System <authorized-sender@example.com>
RESET_OTP_SECRET=replace-with-a-separate-random-secret-of-at-least-32-bytes
```

Reset/probation mail uses STARTTLS on 587 or TLS on 465; port 25 is rejected. The older advisor-mail helper has separate transporter behavior; inspect it before choosing alternative ports. Automated mail mocks do not verify delivery.

### 4. Configure the client

Vite proxies `/api` to `http://localhost:5000`. The Axios client also maps the exact default URL below to `/api`, keeping normal development requests behind that proxy. An explicit nondefault API URL can be set in ignored `client/.env`:

```dotenv
VITE_API_URL=http://localhost:5000/api
```

Keep `CLIENT_URL` equal to the browser's frontend origin, including host and port. If changing the API port, set `VITE_API_URL`; the default proxy remains configured for 5000. Restart both applications after environment changes.

### 5. Prepare development data

On your intended development database only:

```sh
npm run seed --prefix server
npm run seed:verify --prefix server
```

The [seed guide](server/scripts/SEED_DATA.md) describes fictional accounts, passwords and safeguards. Seeding adds missing development accounts, preserves existing ones, does not clear collections and does not run at startup. It does not create every academic scenario. Review [evaluation fixtures](server/scripts/SPRINT2_EVALUATION.md) before using their separate preparation tools; dated account states may have changed.

### 6. Run locally

```sh
npm run dev
```

Open **http://localhost:5173**. Check **http://localhost:5000/api/health** for API status. To run separately, use two terminals from the repository root:

```sh
npm run server
npm run client
```

For the API without nodemon: `npm start --prefix server`. Build the client with `npm run build --prefix client`; `npm run preview --prefix client` previews it locally. Preview is not a complete production deployment.

### 7. Optional integration setup

**Google Calendar:** enable Calendar API in a Google Cloud project, configure OAuth consent/test users as applicable, and create a Web application OAuth client. Register the exact callback and configure:

```dotenv
GOOGLE_CLIENT_ID=your-web-client-id
GOOGLE_CLIENT_SECRET=your-web-client-secret
GOOGLE_REDIRECT_URI=http://localhost:5000/api/calendar/google/callback
CALENDAR_TOKEN_KEY=your-base64-encoded-32-byte-key
```

Generate the encryption key locally:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Put the value in ignored `.env`; keep it stable for existing encrypted connections. The application uses OAuth, PKCE and `calendar.app.created` scope, not a calendar password. Connect from student **Schedule** controls. See [calendar setup](server/CALENDAR_AND_WORKFLOW_INTEGRATION.md) for consent, refresh and limitations.

**Stripe:** the current provider is Stripe test Checkout through REST. Configure:

```dotenv
STRIPE_SECRET_KEY=sk_test_your-test-secret
STRIPE_WEBHOOK_SECRET=whsec_your-listener-secret
```

Follow [Stripe test setup](server/PAYMENT_SANDBOX_SETUP.md) for CLI listening, test cards and browser verification. The webhook is `POST /api/financial/stripe/webhook`. A success redirect alone does not establish payment: signed webhook/status reconciliation confirms settlement. No Stripe npm SDK, Paymob credentials or removed local card simulator is required. Keep all provider secrets out of commits.

## API References

Base URL: `http://localhost:5000/api`. Except health/login/reset, the Google callback and signed Stripe webhook, endpoints require `Authorization: Bearer <token>`. Route-level roles below are supplemented by service ownership, assignment, eligibility, deadline and state checks. IDs are MongoDB document IDs unless specified otherwise.

| Method | Path after `/api` | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | Public | API status |
| POST | `/auth/login` | Public | Sign in with email/password |
| GET | `/auth/me` | Authenticated | Restore safe session identity |
| POST | `/auth/password-reset/request` | Public, rate-limited | Request an OTP |
| POST | `/auth/password-reset/confirm` | Public, rate-limited | Verify OTP and change password |
| GET | `/students` | Administrator, Coordinator | Search/filter/paginate students |
| GET | `/advisors` | Administrator, Coordinator, Advisor | Advisor roster/filter data |
| PUT | `/advisors/students/:studentId/advisor` | Coordinator | Assign/reassign and notify |
| GET | `/advising/students` | Administrator, Coordinator, Advisor | Scoped advising records |
| GET | `/academic-history/:studentId` | Advising Student, Advisor, Coordinator | Scoped academic history |
| GET | `/schedule-lifecycle/students/:studentId/draft` | Advisor, Coordinator | Read term draft |
| PUT | `/schedule-lifecycle/students/:studentId/draft` | Advisor, Coordinator | Save draft under academic rules |
| POST | `/schedule-validation/students/:studentId/draft/ready-for-review` | Advisor, Coordinator | Validate before student review |
| POST | `/eligible-swaps/requests` | Normal Student | Create group swap request |
| GET | `/notifications` | Authenticated | Own notifications |
| PATCH | `/notifications/:id/read` | Recipient | Mark owned notification read |
| GET | `/workflow-dashboard` | Coordinator | Derived pending work and group/filter data |
| GET | `/schedule-audit` | Coordinator, Administrator | Global/student-scoped history |
| GET | `/schedule-audit/export` | Coordinator, Administrator | CSV history export |
| GET | `/calendar` | Normal/Advising Student | Connection status |
| POST | `/calendar/google/connect` | Normal/Advising Student | Begin browser-bound OAuth |
| GET | `/calendar/google/callback` | OAuth callback validation | Finish Google authorization |
| POST | `/calendar/sync` | Normal/Advising Student | Queue sync (`202`) |
| GET | `/financial/me/history` | Eligible student | Own financial history |
| POST | `/financial/me/documents/:recordId/reversal-request` | Owning eligible student | Request reversal with reason |
| POST | `/financial/reversal-requests/:id/decision` | Coordinator, Administrator | Decide reversal request |
| POST | `/financial/stripe/webhook` | Stripe signature validation | Receive test payment events |

Example login:

```http
POST /api/auth/login
Content-Type: application/json

{"email":"dev.coordinator@guc.edu.eg","password":"<your-development-password>"}
```

Use the returned token for authenticated requests. Example assignment:

```http
PUT /api/advisors/students/<student-database-id>/advisor
Authorization: Bearer <token>
Content-Type: application/json

{"advisorId":"<advisor-database-id>"}
```

Errors commonly use `400` for invalid input, `401` for authentication, `403` for denied access, `404` for absent/inaccessible records and `409` for stale/conflicting transitions. Inspect handlers for exact payloads; response shapes vary. Mounted route groups are listed in [server.js](server/server.js), with handlers under [server/routes](server/routes).

## Tests

The server uses **Node's built-in test runner**, not Jest. Database-backed suites use temporary MongoDB fixtures/replica sets. Integration adapters are substituted in isolated tests; automated success does not prove real SMTP, Google or Stripe credentials work.

### Run checks

From the repository root:

```sh
npm test --prefix server
npm run test:auth --prefix server
npm run test:accounts --prefix server
npm run test:reset --prefix server
npm run test:seed --prefix server
npm run test:available-notifications --prefix server
npm run test:calendar-workflows --prefix server
npm run test:sprint2-review-fixes --prefix server
npm run test:meetings --prefix server
npm run build --prefix client
npm run lint --prefix client
```

The default server script enumerates files: it does **not** discover every suite automatically. The additional 77-test check reported above was run from `server` with:

```sh
node --test tests/slotChangeAdjudication.test.js tests/gradPlanGovernance.test.js tests/termReplication.test.js
```

`mongodb-memory-server` may download a MongoDB binary and needs local ports. Set `MONGOMS_SYSTEM_BINARY` to use a compatible cached executable; PowerShell example: `$env:MONGOMS_SYSTEM_BINARY = 'C:/path/to/mongod.exe'`. Isolated suites do not need the application's Atlas database.

For optional meeting browser QA, run `node server/tests/helpers/meetingUiQa.mjs` from the repository root. It creates a disposable local database and serves the test UI at `http://127.0.0.1:5174`, prints temporary account details, disables SMTP recipients and does not start background jobs. Stop it with Ctrl+C. It does not seed or connect to Atlas.

### Representative automated cases

| Scenario | Expected behavior | Source |
| --- | --- | --- |
| Login/session access | Active role/domain-valid users authenticate; invalid/inactive identities fail | [auth.test.js](server/tests/auth.test.js) |
| OTP expiry, resend, concurrent use | Expired/consumed codes fail; successful reset revokes previous sessions | [passwordReset.test.js](server/tests/passwordReset.test.js) |
| Advisor assignment | New advisor gets one notification; unchanged/conflicting requests add none; failed writes roll back | [advisorManagement.test.js](server/tests/advisorManagement.test.js) |
| Notification ownership | Other users cannot list or mark the recipient's notification read | [notifications.test.js](server/tests/notifications.test.js) |
| Probation/reminder eligibility | Completed assessments and assigned open schedules qualify; repeated polling deduplicates | [notificationJobs.test.js](server/tests/notificationJobs.test.js) |
| Actual-load extra-hours quotes | Registrations and unused allowance affect billable hours without duplicate registration | [extraHoursActualLoad.test.js](server/tests/extraHoursActualLoad.test.js) |
| Calendar/lifecycle integration | OAuth, reconciliation, history and rollback expectations exercised; **five tests currently fail** | [calendarWorkflows.test.js](server/tests/calendarWorkflows.test.js) |
| Slot-change decisions | Ownership, transitions and schedule updates obey workflow rules | [slotChangeAdjudication.test.js](server/tests/slotChangeAdjudication.test.js) |
| Term replication | Conflicts detected; enrolled students/capacity consumption are not copied | [termReplication.test.js](server/tests/termReplication.test.js) |

### Configured-database checks

`npm run test:integration --prefix server` is opt-in and uses `MONGO_URI`. It writes QA records and attempts cleanup: run only on a dedicated development database after reviewing [admin.integration.test.js](server/tests/admin.integration.test.js). [seed.integration.test.js](server/tests/seed.integration.test.js) is also outside default isolated testing. Do not run a broad test-file wildcard against a shared database without inspecting these suites.

### Manual checks

Check each role's destination, refresh/logout, unauthorized URLs, staff filters and student details. On isolated academic data, prepare a draft, resolve validation, expose review, submit/withdraw/decide slot changes, settle charges, process and reopen with a reason. Check student visibility, notifications/read state, review queue and automatic history after transitions. Use the integration guides for live Google consent, SMTP delivery and Stripe test outcomes; screenshots do not replace these checks.

## How to Use

1. **Sign in** with an existing active GUC account. Student/staff domains differ; there is no registration screen. The seed guide supplies local development account information.
2. **Administrator:** maintain Academic terms, Course catalogue and Course offerings; manage account status. Configure periods, deadlines and offerings before dependent scheduling operations.
3. **Coordinator:** use Students, Advisors and Advisor assignments. Open student details for academic/advising actions. **Review queue** shows derived blockers and requests; **Schedule audit** shows recorded history.
4. **Advisor:** filter the advising roster to assigned students, inspect history/preferences, select courses and edit timetables. Validate before student review; resolve requests/settlement before processing. Use graduation-plan and exit-exam workflows where eligible.
5. **Advising Student:** review preferences, academic history/transcripts, visible schedule, slot-change requests, accepted graduation plan and payment records. Staff prepare drafts in their workspace.
6. **Normal Student:** open the assigned Schedule and group-swap workspace; use eligible groups/requests according to term and capacity rules.
7. **Notifications:** use the bell to open owned events and mark them read. **Calendar:** student Schedule controls connect/disconnect Google and request processed-schedule sync.

Missing/disabled actions may reflect assignment, deadline, no current term or an unresolved prerequisite. Read the displayed validation/blocking reason rather than editing database state to bypass it.

## Contribute

- Read the workbook requirement and agree on ownership. Keep UI, API, authorization and database rules consistent.
- Start from updated `main`, use a focused branch and meaningful commits. Add appropriate regression checks for behavior changes and update documentation/screenshots.
- Run affected suites and relevant client checks. Report existing failures separately; do not claim a clean suite when checks fail.
- Open a PR describing the problem, resulting behavior, requirement references and actual verification. Obtain team review; avoid force pushing shared work.
- Keep `.env`, tokens and keys out of commits. Use isolated fixtures for destructive scenarios and coordinate shared-database maintenance.

The course brief separately specifies meaningful per-member commits, an integrated evaluation branch, reports on `REPORTS` and AI chatlog submission. Follow current course/team instructions; this README does not replace those deliverables or authorize automatic submissions.

## Credits

- **Commandos Expanded team:** attribution is recorded in the [contribution history](https://github.com/Advanced-Computer-Lab-2026/Commandos-Expanded/graphs/contributors). No unverified roster or individual responsibility is inferred.
- **GUC Advanced Computer Lab teaching team:** requirements, curriculum context and section 6.3.3 of `CSEN704 - ACL Course Information (Project)-3.pdf`.
- **Supplied architecture reference:** `GUC Advising System - MongoDB Schema Design & Architecture.pdf`; executable models remain the source for current schema behavior.
- **README template:** [Great Learning README guide](https://www.mygreatlearning.com/blog/readme-file/), linked by the brief.
- **Technical references:** [React](https://react.dev/), [React Router](https://reactrouter.com/), [Express](https://expressjs.com/), [Mongoose](https://mongoosejs.com/docs/), [MongoDB transactions](https://www.mongodb.com/docs/manual/core/transactions/), [Vite](https://vite.dev/guide/), [Nodemailer](https://nodemailer.com/), [bcryptjs](https://github.com/dcodeIO/bcrypt.js), [jsonwebtoken](https://github.com/auth0/node-jsonwebtoken), [Google Calendar API](https://developers.google.com/workspace/calendar/api/guides/overview), and [Stripe testing](https://docs.stripe.com/testing).
- **AI assistance:** Codex assisted with implementation, testing and documentation. Team members remain responsible for reviewing contributions and supplying required chatlogs.

Contributors must add other articles, repositories, tutorials or YouTube videos they actually used. This list does not invent unverified sources or assert that undeclared sources do not exist.

## License

**No repository-wide license has been agreed or supplied in a root `LICENSE` file.** The server package declares `ISC`; root/client metadata does not establish a consistent license for the whole project. This README records that state and does not select a license for the team.

Third-party dependencies retain their own licenses. Examples from installed package metadata:

| Dependencies | License identifier |
| --- | --- |
| React, React DOM, React Router, Express, Mongoose, Vite, Axios, jsonwebtoken, ESLint | MIT |
| Lucide React | ISC |
| bcryptjs | BSD-3-Clause |
| Nodemailer | MIT-0 |
| dotenv | BSD-2-Clause |
| multer, csv-parser, PDFKit | MIT |

### Stripe reference requested by the course rubric

The course rubric explicitly requests an **[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)** reference when Stripe is used. That reference is included here for the rubric. The current integration calls Stripe's REST API directly and installs no Stripe SDK; this reference does not assign Apache 2.0 to this repository or assert that Stripe's hosted service is licensed under it. Consult [Stripe's service agreement](https://stripe.com/legal/ssa) for the provider's applicable terms.

Consult the full notices shipped with each package. MongoDB and Google/Stripe services have their own terms. The team must agree the repository license and reconcile metadata before describing the project as consistently licensed for redistribution.
