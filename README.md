# Commandos Expanded — GUC University Schedule Management System

A MERN web application for the German University in Cairo that brings student scheduling, academic advising, advisor coordination, and academic administration into one platform.

Developed for **CSEN 704 / DMET 706 — Advanced Computer Lab, Winter 2026**. This README describes the current implementation, not the completed project.

## Motivation

Advising students need their schedules prepared and reviewed with academic advisors. Coordinators need to find students, track their progress, and manage advisor assignments. Administrators need a consistent course catalogue and academic calendar. The project aims to replace disconnected, paper-based advising activities with a shared system that preserves academic records and provides clear responsibilities for each role.

The supported roles are Normal Student, Advising Student, Advisor, Coordinator, and Administrator. Normal students and advising students follow different scheduling workflows; those complete workflows are still under development.

## Build Status

**In development — Sprint 1. Last reviewed: 4 October 2026, including OTP reset and Requirement 10 on the `account-status` branch.**

| Check | Latest verified result |
| --- | --- |
| Server automated suite | 205 default-suite tests and 6 additional incoming directory/offering tests passed against isolated MongoDB fixtures; includes transcript/PDF/ownership, repair, mandatory courses and merged workflow/count regression checks |
| Client lint | Academic history/transcript/navigation files changed for the integration pass. Full lint has 19 errors and one warning in files identical to latest main (advisor table, shared filters/search, offering pages and staff schedule list) |
| Client production build | Passed: `npm run build --prefix client` |
| Browser verification | Coordinator directory/quick-view/history and advising links; advisor history/transcript/year selection; student history/transcript; one PDF control and no embedded duplicate transcript for all three roles |
| Deployment / CI | Local development verified; no hosted deployment or automated CI workflow is configured in this repository |

These results describe the implemented subset. Passing tests does not mean all sprint requirements have been completed.

### Academic history and transcripts (Requirements 54–56)

Advising students can open their own Academic history and Transcript pages. Advisors and coordinators can open Academic history and Transcript from student details and the advising directory. History shows the academic summary and completed, current and remaining courses. All three roles select an attended academic year and download the displayed results from one separate Transcript page. History does not embed a second transcript viewer. Requirement 54 applies to Advising Students; Normal Students remain outside its scope.

Transcripts combine recorded academic attempts with legacy completed-course records, suppress duplicate copies and preserve separate makeup attempts. Both the transcript page and its PDF group results into Winter, Spring, Summer, First Makeup and Second Makeup. Failed and unattended attempts with a recorded academic year are included; missing dates are reported without inventing a year. Student access remains restricted to their own records.

### Known issues, limitations, and unfinished work

- **Requirements 54–56 and 61:** Advising Students have academic-history links in coordinator results and quick view, staff advising lists and student details. History contains completed/current/remaining courses with no embedded transcript or Academic Year column. All permitted roles use one dedicated transcript/PDF page with Winter, Spring, Summer and both makeup seasons. Recorded attempts and legacy results share one reader; passed courses clear stale mandatory candidates. The development database repair preview checked 15 advising users and found no changes or issues. See `server/scripts/ACADEMIC_HISTORY_REPAIR.md` for the backup-protected preview/apply repair workflow.
- **Requirement 2:** OTP password reset is implemented; actual email delivery still needs SMTP credentials and an authorized sender. There is no console-code fallback.
- **Requirement 10:** administrators can activate/deactivate all five account roles through User accounts and student details. Self-deactivation is blocked; status changes preserve records and assignments. No new account-change audit collection or notifications are included.
- **Requirements 6–8:** student search and a student-type filter work. The directory does not yet expose every required field/filter, and the complete workflow-driven status calculation depends on unfinished scheduling actions.
- In-app notifications/read status, complete advising schedule creation/review/approval/processing, swaps, financial/payment workflows, graduation planning, and external integrations remain unfinished. Model files for a feature are not evidence that its UI and API work.
- Advisor/student dashboards currently provide profile and account overviews, not the complete scheduling workspaces.
- Actual advisor email delivery requires SMTP configuration. Without it, the existing mailer logs a JSON message rather than delivering email. A roster change can succeed while returning `emailSent: false` if delivery fails.
- Logout removes the local browser token; it does not revoke an issued JWT. Password reset and account deactivation revoke previously issued sessions using `sessionVersion`. Reactivation requires fresh login. Tokens expire after eight hours and are stored in `localStorage`; a production session-storage/security review remains necessary.
- The reset service hashes new passwords with bcrypt cost 12 (including a generated salt) and enforces 12 characters minimum / 72 UTF-8 bytes maximum. Other password-creation paths must explicitly hash passwords: the User model has no automatic hashing hook. Login's input cap is not a bcrypt-length policy.
- Reset IP/email abuse counters are bounded and process-local. A multi-instance deployment needs a shared limiter store; the account resend cooldown and challenge consumption already use atomic MongoDB writes.
- Multi-document operations require MongoDB Atlas or a replica set. A standalone MongoDB server is insufficient for transaction-dependent writes.
- The seed supplies demonstration users, not a complete curriculum or scheduling dataset. Existing users are reused without resetting their data or passwords; screenshots may differ from a fresh database.
- Deadline hooks protect supported Mongoose write paths, but raw MongoDB collection writes bypass them. Future scheduling handlers must enforce deadlines and reference validation too.
- UI/UX, accessibility, deployment, the complete requirements checklist, external-source credits, and the repository's license decision still need final team review before Sprint 2 submission.

## Code Style

Advisors and coordinators use the shared **Advising students** roster. It shows assigned advisors, workflow statuses, blocking steps and last updates, with combined Advisor, Major, Advising reason, Workflow status and Pending request type filters. Advisors can choose **My assigned students**; Clear Filters resets every filter. Processed and Reopened remain separate statuses. Roster actions open advising details, academic history or transcript/PDF. The coordinator's **Students** directory remains available for both student types, and the old `/advisor/students` URL redirects to the consolidated advising roster.

Requirement 83 uses the actual selected-course load in the student's term schedule. Already registered courses are excluded from the picker and rejected again during preview, submission and approval. Pending course additions reserve their full credits; activated additions are counted in the schedule once. Unused ordinary and activated allowance is applied first, and only the remaining excess is billed and approved. For example, 25 registered hours with a 28-hour standard allowance permits a six-hour addition to reach 31, requesting three extra hours. Req 60 Bachelor Project accompanying courses retain full-course approval and pricing. Extra-hour requests remain available even when other courses fit the standard allowance. Validation blocks a request only if one of its selected courses individually fits within the remaining standard allowance; unselected courses do not block requests. Unused allowance is consumed in requested-course selection order; there is no proportional splitting into artificial fractional hours. Non-graduating students remain limited to standard allowance plus three, within 34; a proven one-year graduate may reach 34. Approval rechecks the quotation, settlement checks both the policy ceiling and paid/approved coverage, and historical financial amounts are preserved.

Extra-hours settlement does not require a pre-existing advising schedule. Successful payment or confirmed installment deferral creates an advising draft when missing and adds the approved courses in the same transaction. Failed/cancelled payments leave no draft behind. Existing processed schedules still require reopening.

The repository uses JavaScript ES modules (`import`/`export`) on the client and server. React components use **PascalCase** names, such as `LoginPage` and `ProtectedRoute`. Functions and local variables use **camelCase**, such as `hasValidLoginIdentity` and `getStudentDetail`; fixed constants commonly use **UPPER_SNAKE_CASE**.

React pages/components use `.jsx`. Backend responsibilities are separated into routes, controllers, services, models, middleware, and utilities. Controllers handle HTTP input/output; services enforce business rules and persistence. Reusable React hooks manage loading and submission states. Backend validation and role middleware remain authoritative even when the UI also validates input or hides actions.

Existing files vary in formatting; no repository-wide Prettier configuration or universal style migration has been applied. Follow the surrounding file's style, keep changes focused, and run the client's ESLint configuration before submitting frontend changes.

### Project structure

```text
Commandos-Expanded/
├── client/
│   ├── src/
│   │   ├── api/          # Axios client and endpoint wrappers
│   │   ├── components/   # Layouts, forms, modals, auth guards, profile cards
│   │   ├── context/      # Shared authentication/session state
│   │   ├── pages/        # Role-specific pages and authentication screens
│   │   └── App.jsx       # Workspace routes and role guards
│   └── package.json
├── server/
│   ├── config/           # MongoDB connection and mail transport
│   ├── controllers/      # HTTP request/response handlers
│   ├── middleware/       # Authentication, roles, safe error responses
│   ├── models/           # Mongoose schemas and indexes
│   ├── routes/           # API endpoint definitions
│   ├── services/         # Business rules and database operations
│   ├── scripts/          # Explicit development seed and verification
│   ├── tests/            # Node test runner suites
│   ├── utils/            # Validation, safe identity responses, deadline hooks
│   └── server.js         # Express app and mounted APIs
├── assets/readme/        # Screenshots used below
├── package.json          # Combined development commands
└── README.md
```

## Screenshots

Actual running application screenshots captured on 3 October 2026 using fictional development accounts. They show current functionality; dataset contents and dates are illustrative. No application data was created, updated, or deleted to capture these images.

### 1. GUC account login

![Login screen for existing GUC accounts](assets/readme/01-login.jpg)

### 2. Administrator academic terms

![Academic calendar, advising deadlines, and term management](assets/readme/02-academic-terms.jpg)

### 3. Administrator course catalogue

![Course catalogue with filters and course actions](assets/readme/03-course-catalogue.jpg)

### 4. Coordinator student directory

![Student directory with search, student-type filter, and detail links](assets/readme/04-student-directory.jpg)

### 5. Coordinator advisor management

![Advisor roster and management actions](assets/readme/05-advisor-management.jpg)

### 6. Advising student profile

![Role-specific student profile and assigned advisor information](assets/readme/06-student-profile.jpg)

## Tech / Framework Used

| Technology | Use in this project |
| --- | --- |
| MongoDB + Mongoose 9 | Persist users, academic terms, courses, relationships, and advising records; validate schemas and perform transactions |
| Express 5 + Node.js | REST API, authentication, authorization, validation, and business services |
| React 19 + React Router 7 | Role-specific pages, shared session state, and navigation |
| Vite 8 | Client development server and production bundle |
| Axios | Shared HTTP client with bearer-token attachment |
| bcryptjs + jsonwebtoken | Salted password-hash verification and signed eight-hour JWT sessions |
| Nodemailer | SMTP password-reset emails; advisor roster-change emails through SMTP or development JSON transport |
| Lucide React + CSS | Icons and the current application interface |
| Node's built-in test runner + mongodb-memory-server | Unit/HTTP checks and isolated database tests |
| ESLint | Frontend static checks |
| Git + GitHub | Feature branches, pull requests, reviews, and contribution history |

Additional installed packages include `csv-parser`, `multer`, and `pdfkit`. Their presence supports planned work; it does not establish that CSV import, uploads, or PDF exports are currently implemented. Exact resolved dependency versions are recorded in the committed lockfiles.

## Features

Requirement numbers refer to the supplied **University Scheduling System Requirements** workbook. “Available” describes the current implementation; the TA's end-to-end evaluation determines requirement credit.

| Requirement | Current functionality | Status |
| --- | --- | --- |
| 1 | Existing-account login for all five roles; GUC role/domain checks; bcrypt verification; session restoration; inactive-account rejection; role-based navigation | Available |
| 2 | GUC email OTP password reset, expiry, attempt/resend limits, salted bcrypt password replacement and session revocation | Implemented; real delivery requires SMTP configuration |
| 3 | Sign out from role workspaces; shared session is cleared | Available; local logout limitation documented above |
| 4 | View only the signed-in user's profile; students see academic fields and assigned advisor when applicable | Available |
| 6 | Staff directory with student identity, type, major, activity status, and detail navigation | Partial: remaining fields and full derived workflow behavior pending |
| 7 | Search students by full name, email, or student ID | Available |
| 8 | Filter directory by student type | Partial: other required filters pending |
| 9 | Coordinator/Administrator opens student details, academic information, advisor information, and recent activity | Available |
| 10 | Administrator activates/deactivates user accounts; academic/scheduling/history data preserved; deactivation revokes sessions and pending reset codes | Available |
| 11–12 | Coordinator looks up advisors by GUC email and adds/removes them from the advising roster; history is preserved | Available |
| 13 | Advisor receives add/remove email through configured SMTP; failures are reported | Implemented; real delivery depends on environment |
| 14 | Coordinator assigns/reassigns an advisor to an advising student; concurrent changes are detected and history is preserved | Available |
| 15 | Advising student sees assigned advisor's name/email in their own profile | Available through profile |
| 16–17 | Administrator creates/edits terms, teaching dates, advising/swap deadlines; ended-term edits are blocked | Available term management; future dependent actions still need integration |
| 18–21 | Administrator creates, lists, views, edits, and safely deletes catalogue courses, including electives/prerequisites | Available |
| 28–30 | Coordinator creates/edits standard schedule templates and assigns/reassigns matching normal students; publication, capacity, and history rules are enforced | Available; published offerings and replica-set transactions required |
| 5 and remaining workbook requirements | Notifications and the remaining university scheduling workflows | Not complete; see Build Status |

### Business rules and data architecture

- Staff use `@guc.edu.eg`; both student roles use `@student.guc.edu.eg`. There is no sign-up; credentials must already exist in MongoDB.
- Authentication reloads the current user for protected requests. Role middleware protects APIs independently of React guards.
- Main active collections include `users`, `academicterms`, `courses`, and `activitylogs`. Term changes can update related `courseofferings`; advisor changes can affect related schedules and history. Other models provide the foundation for unfinished workflows.
- Mongoose ObjectIds link records. APIs expect MongoDB `_id` values, not a displayed student ID such as `99-90013`.
- Term dates are calendar days. Deadline inputs use the browser's local timezone and are stored as UTC instants. An action is allowed at its deadline and blocked strictly afterward.
- Term edits are blocked after the original end date's final UTC day, including attempts to extend an ended term. Academic years use consecutive `YYYY/YYYY` values.
- Course codes are normalized, prerequisites must exist and remain acyclic, and credit hours must equal lecture + tutorial + lab hours. Lists support search/filter/pagination.
- Updates use the original `updatedAt` value to detect stale records. Linked catalogue courses cannot be deleted; `409` preserves dependent records instead of cascading deletion.
- Advisor roster membership (`isAdvisingActive`) and account login access (`isActive`) are separate concepts. Removing an advisor from the roster does not delete their account or previous activity.

## Standard schedule templates (Requirements 28–30)

Coordinators can open `/coordinator/schedule-templates` to create or edit a
template for an academic term, major, semester and study group, then assign or
reassign active normal students from the matching cohort. Requirements 32, 33
and 49 are outside this implementation.

All `/api/schedule-templates` endpoints require an active Coordinator token.

| Operation | Endpoint |
| --- | --- |
| List/filter templates | GET /api/schedule-templates?term=&major=&semester=&isPublished=&page=1 |
| Term choices | GET /api/schedule-templates/options |
| Eligible published offerings | GET /api/schedule-templates/offerings?term=&major=&semester= |
| Read a template | GET /api/schedule-templates/:id |
| Create/edit a template | POST /api/schedule-templates; PATCH /api/schedule-templates/:id |
| Find matching normal students | GET /api/schedule-templates/students?term=&major=&semester=&search=&page=1 |
| Assign/reassign one student | PUT /api/schedule-templates/:id/students/:studentId |

Create/edit payloads use `term`, `major`, `semester`, `studyGroup`,
`courseIds`, `slots` and `isPublished`. Each slot contains only
`{ courseOffering, slotId }`; the server derives course codes and timetable
details from the selected term's published offerings. The major is CS or DMET;
semester is 1–10, matching the student model. Study group names are trimmed and
uppercased and are unique within a term, major and semester. An offering's
configured eligible groups must match the cohort; an empty eligibility list
uses its catalogue course's major eligibility.

A draft may have incomplete component selections. Publishing requires one
slot for every lecture, tutorial and lab with positive hours in each selected
course, and selections must not overlap. Templates allocate no seats themselves.
A student's processed schedule is created only when assigned to a published
template, and the server rechecks publication, authoritative slot details and
capacity immediately before saving.

The mapping UI supplies the template's `updatedAt`, plus the student's
`expectedGroup` (null if unassigned) and `expectedVersion` (0 if no schedule).
Stale mappings return 409. Editing also accepts `updatedAt` and the UI supplies
it. Assignment, processed schedule, slot counts, workflow status and activity
entry commit in one MongoDB transaction. Reassignment releases old seats and
reserves new ones; slots shared by both groups keep their seat allocation.
An advising schedule cannot be overwritten by this operation.

Template content edits preserve existing processed schedule snapshots.
A group with processed schedules cannot be renamed, moved or unpublished.
The schedule stores its `sourceTemplate`; older schedules without this link
also protect templates with their recorded term and study group. Standard
mapping does not use the advising or student swap deadline.

MongoDB Atlas or a replica set is required for transactions. Academic terms,
catalogue courses and published offerings must already exist; this feature
does not seed or implement the separate offering administration requirements.
The new API tests use an isolated in-memory replica set and do not connect to
the configured application database.

Run the server suite with `JWT_SECRET` configured (a temporary test value is
sufficient), then `npm test --prefix server`. The suite includes
`server/tests/scheduleTemplate.test.js`. Client checks are
`npm run lint --prefix client` and `npm run build --prefix client`.

## Code Examples

The following six function examples come from the current source. Imports and surrounding context are omitted where appropriate; use the linked files for the complete implementation.

### 1. Validate a login role and email domain

Source: [server/utils/authIdentity.js](server/utils/authIdentity.js).

```js
export function hasValidLoginIdentity(user) {
  const domain = STUDENT_ROLES.has(user.role) ? 'student.guc.edu.eg'
    : STAFF_ROLES.has(user.role) ? 'guc.edu.eg' : null;
  if (!domain || typeof user.email !== 'string') return false;
  const parts = user.email.toLowerCase().split('@');
  if (parts.length !== 2) return false;
  const [local, actualDomain] = parts;
  return /^[a-z0-9._%+-]+$/i.test(local) && actualDomain === domain;
}
```

This function is shared by login and protected-session checks so both enforce the same identity rules.

### 2. Return a safe session response

Source: [server/utils/authIdentity.js](server/utils/authIdentity.js).

```js
export function sessionUser(user) {
  return { _id: user._id, fullName: user.fullName, email: user.email,
    role: user.role, isActive: user.isActive };
}
```

Only these fields reach the login/session response. Password hashes, OTP fields, and integration credentials are excluded.

### 3. Enforce backend role access

Source: [server/middleware/roles.js](server/middleware/roles.js).

```js
export const role = (...allowed) => (req, res, next) => {
  if (!req.user) return next(new ApiError(401, 'Authentication required'));
  if (!allowed.includes(req.user.role)) {
    return next(new ApiError(403, 'You do not have access to this resource'));
  }
  next();
};
```

Routes call this after authentication, for example `role('Coordinator', 'Administrator')` for student details.

### 4. Enforce an academic deadline

Source: [server/services/academicTermService.js](server/services/academicTermService.js).

```js
export function checkDeadline(term, action, now = new Date()) {
  const field = { advising: 'advisingDeadline', swap: 'normalStudentSwapDeadline' }[action];
  if (!field) throw new ApiError(400, 'Unknown deadline action.');
  if (!term?.[field] || !Number.isFinite(new Date(term[field]).getTime())) {
    throw new ApiError(409, 'The applicable deadline has not been configured.');
  }
  if (now > new Date(term[field])) {
    throw new ApiError(409, action === 'swap'
      ? 'The whole-schedule swap deadline has passed.'
      : 'The advising deadline has passed.');
  }
}
```

The injectable `now` makes exact deadline boundaries testable without changing the computer's clock.

### 5. Validate pagination inputs

Source: [server/utils/adminValidation.js](server/utils/adminValidation.js).

```js
export function pagination(query) {
  const page = Number(query.page ?? 1), limit = Number(query.limit ?? 20);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit)
      || limit < 1 || limit > 100) {
    throw new ApiError(400, 'Invalid pagination.');
  }
  return { page, limit };
}
```

Shared validation gives directory and catalogue APIs predictable page sizes and prevents unsupported values.

### 6. Block a page until the session and role are valid

Source: [client/src/components/auth/ProtectedRoute.jsx](client/src/components/auth/ProtectedRoute.jsx).

```jsx
export default function ProtectedRoute({ roles }) {
  const { status, user } = useAuth();
  if (status === 'loading' || status === 'error') return <SessionStatus />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) {
    return <Navigate to={homeForRole(user.role)} replace />;
  }
  return <Outlet />;
}
```

This prevents the UI from rendering another role's workspace. Backend permission checks still protect every sensitive operation.

## Installation

### Prerequisites

- Git, Node.js, and npm. Vite 8 requires **Node.js 20.19+ within v20, or 22.12+ on newer versions**. The most recent local checks used Node.js 26.6.0 and npm 11.18.0.
- MongoDB Atlas or a local MongoDB replica set for transaction-dependent operations. A MongoDB database with existing user records is needed for login.
- A browser. VS Code and Postman are useful development tools, but Postman is not required to run the automated tests.
- An SMTP account if actual advisor emails need to be delivered.

### 1. Clone and install the locked dependencies

```sh
git clone https://github.com/Advanced-Computer-Lab-2026/Commandos-Expanded.git
cd Commandos-Expanded
npm ci
npm ci --prefix server
npm ci --prefix client
```

The root `npm run install:all` command is also available, but it uses `npm install`; `npm ci` is preferable when reproducing the committed lockfiles.

### 2. Configure the server

Create an ignored `server/.env` file. Replace these placeholders with your local configuration; never commit credentials.

```dotenv
MONGO_URI=mongodb://127.0.0.1:27017/commandos_dev?replicaSet=rs0
JWT_SECRET=replace-with-a-private-random-secret
PORT=5000
CLIENT_URL=http://localhost:5173
```

The example URI assumes that a local replica set named `rs0` has already been initialized. Alternatively, use your authorized Atlas connection string with an explicit database name. Ensure Atlas network access permits your development machine. Run backend commands from `server`, or use the npm scripts below, so its environment is loaded correctly.

For password reset, add these required email settings using your provider's values:

```dotenv
SMTP_HOST=your-smtp-host
SMTP_PORT=587
SMTP_USER=your-smtp-user
SMTP_PASS=your-smtp-password
MAIL_FROM=GUC Advising System <your-authorized-sender@example.com>
RESET_OTP_SECRET=replace-with-a-separate-random-secret-of-at-least-32-bytes
```

Password reset defaults to **587 with required STARTTLS**. Use **465 for TLS from connection start** if your provider requires it. Port **25 is rejected**. Certificate verification stays enabled. `MAIL_FROM` must be a sender authorized by your provider; use a separate `RESET_OTP_SECRET`, not the JWT secret. Restart the server after changing configuration. Missing/invalid configuration returns `503` before looking up an account. No OTP, password, SMTP credentials, or provider error details are logged.

The older advisor-mail transporter remains separate: it defaults to port 2525 when no port is supplied and uses JSON logging without `SMTP_USER`. Its connection settings may need adaptation for the chosen provider, especially port 465. Configuring reset SMTP does not change that older implementation.

Reset codes have six digits, expire in 10 minutes, and allow five incorrect attempts. Resend has a 60-second account cooldown and replaces the previous code. Request limits are three per normalized email and 20 per IP per 15 minutes; confirmation allows 20 per IP per 15 minutes. Email-limit suppression, nonexistent accounts, inactive accounts and delivery failures all return the same generic `202` request response; IP limits return `429` with `Retry-After`. Password reset consumes the challenge atomically, increments `sessionVersion`, and requires a fresh login. Existing documents/tokens without a session version count as version zero, so no backfill is required.

### 3. Configure the client

Create an ignored `client/.env` file:

```dotenv
VITE_API_URL=http://localhost:5000/api
```

If macOS AirPlay occupies port 5000, use `PORT=5001` on the server and `VITE_API_URL=http://localhost:5001/api` on the client. Restart both after environment changes. Keep `CLIENT_URL` aligned with the browser's frontend origin.

### 4. Prepare demonstration users if needed

On your intended development database, explicitly run:

```sh
npm run seed --prefix server
npm run seed:verify --prefix server
```

Seeding creates missing development users and reuses existing users without overwriting them. It never clears collections, runs automatically at startup, or supplies complete term/course/schedule fixtures. It is disabled in production. `seed:verify` reads the configured database without modifying it.

See [the seed guide](server/scripts/SEED_DATA.md) for all 36 fictional accounts and safeguards. Fresh accounts use the development-only password `DevOnly-Commandos-2026!`; existing accounts may retain different passwords. A `SEED_DEV_PASSWORD` override affects newly inserted users only.

### 5. Start the application

```sh
npm run dev
```

This starts the API through nodemon and the client through Vite. Open `http://localhost:5173`. The API defaults to `http://localhost:5000/api`; check `/api/health` to confirm it is running. Separate terminals can run `npm run server` and `npm run client` from the repository root instead.

For the client bundle, run `npm run build --prefix client`; `npm run preview --prefix client` previews that bundle locally. This is not a production hosting configuration.

## API References

Protected endpoints require `Authorization: Bearer <token>`. IDs in routes are MongoDB ObjectIds. The base URL defaults to `http://localhost:5000/api`.

| Method | Route | Access | Purpose / inputs |
| --- | --- | --- | --- |
| GET | `/health` | Public | API health status |
| POST | `/auth/login` | Public | `{ email, password }`; returns `{ token, user }` |
| POST | `/auth/password-reset/request` | Public | `{ email }`; generic `202`, `resendAfterSeconds: 60`; configuration errors `503` |
| POST | `/auth/password-reset/confirm` | Public | `{ email, otp, newPassword, confirmPassword }`; `200` on success, `400` invalid/expired/exhausted code or invalid password |
| GET | `/auth/me` | Any active authenticated role | Safe current session user |
| GET | `/users` | Administrator | Search by name/email/student ID; `role`, `accountStatus` (`Active`/`Inactive`), `page`, `limit`; `{ items, total, page, limit }` |
| PATCH | `/users/:id/status` | Administrator | `{ isActive: boolean, updatedAt: ISO timestamp }`; returns `{ user }`; stale revision `409`, missing account `404`, invalid input/self-deactivation `400` |
| GET | `/profile/me` | Any active authenticated role | Own role-specific profile; `{ success, data }` |
| GET | `/profile` | Any active authenticated role | Alias for own profile |
| GET | `/student-details` | Coordinator, Administrator | `search`, `studentType`, `page`, `limit` |
| GET | `/student-details/:id` | Coordinator, Administrator | Student detail and recent activity |
| GET | `/advisors` | Coordinator | Current advising roster |
| GET | `/advisors/lookup?email=...` | Coordinator | Preview an existing advisor's name/email |
| POST | `/advisors` | Coordinator | Add to roster with `{ email }` |
| DELETE | `/advisors` | Coordinator | Remove from roster with `{ email }`; preserves history |
| PUT | `/advisors/students/:studentId/advisor` | Coordinator | Assign/reassign with `{ advisorId }` |
| GET | `/schedule-templates` | Coordinator | Filter templates by term, major, semester, publication, page/limit |
| GET | `/schedule-templates/options` | Coordinator | Academic term choices |
| GET | `/schedule-templates/offerings` | Coordinator | Published offerings for term, major, semester |
| GET | `/schedule-templates/students` | Coordinator | Matching normal students by cohort/search |
| GET | `/schedule-templates/:id` | Coordinator | Read one template |
| POST | `/schedule-templates` | Coordinator | Create draft/published template |
| PATCH | `/schedule-templates/:id` | Coordinator | Edit template; original `updatedAt` supported |
| PUT | `/schedule-templates/:id/students/:studentId` | Coordinator | Assign/reassign with expected group/schedule version |
| GET | `/academic-terms` | Administrator | `search`, `season`, `page`, `limit` |
| POST | `/academic-terms` | Administrator | Create a validated academic term |
| GET | `/academic-terms/:id` | Administrator | Read one term |
| PATCH | `/academic-terms/:id` | Administrator | Edit a term; include original `updatedAt` |
| GET | `/course-catalogue` | Administrator | `search`, `courseType`, `major`, `offeringSeason`, `page`, `limit` |
| POST | `/course-catalogue` | Administrator | Create a course with validated prerequisite IDs |
| GET | `/course-catalogue/:id` | Administrator | Course details and populated prerequisites |
| PATCH | `/course-catalogue/:id` | Administrator | Edit a course; include original `updatedAt` |
| DELETE | `/course-catalogue/:id` | Administrator | Delete an unused course; original `updatedAt` supported |

Term, catalogue, directory and account list responses use `{ items, total, page, limit }`; the maximum `limit` is 100. Account responses explicitly include only ID, name, email, optional student ID, role, activity status and `updatedAt`. Advisor operations report mail delivery where applicable. Errors normally return `{ message }`: `400` invalid input, `401` missing/invalid session, `403` insufficient role, `404` missing resource, `409` business-rule/stale-record conflict, or `503` missing authentication configuration.

Account status changes require the exact `updatedAt` returned by the list (or `lastUpdate` on student details). Matching status is a no-op after the revision check. Deactivation atomically sets `isActive: false`, increments `sessionVersion` and clears pending reset challenge fields while retaining the resend cooldown. Reactivation restores login eligibility but does not restore old tokens. No user, schedule, history or advisor assignment is deleted or changed by this operation; advisor roster membership remains separate. Protected requests after deactivation fail, while requests already running are not cancelled. No schema migration or new environment variables are needed.

Example development login:

```sh
curl -X POST http://localhost:5000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"dev.admin@guc.edu.eg","password":"DevOnly-Commandos-2026!"}'
```

Use the returned token in a protected request:

```sh
curl http://localhost:5000/api/academic-terms \
  -H 'Authorization: Bearer <token-from-login>'
```

For complete request validation, see the [term service](server/services/academicTermService.js), [catalogue service](server/services/courseCatalogueService.js), and [mounted APIs](server/server.js). Empty route scaffolds are not available endpoints.

## Tests

The server uses **Node's built-in test runner**, not Jest. Tests exercise validation, real bcrypt/JWT behavior, HTTP responses, access permissions, and database-backed business rules. Mail is captured/mocked in reset and advisor tests so tests do not email real accounts. Reset tests use temporary MongoDB and check expiry, concurrent consumption, session revocation, resend replacement, incorrect-attempt limits, SMTP settings and safe failure responses.

### Run checks

```sh
# HTTP authentication/profile tests with mocked database lookups
npm run test:auth --prefix server

# OTP flow using temporary MongoDB and captured test emails
npm run test:reset --prefix server

# Administrator account controls using temporary MongoDB and captured mail
npm run test:accounts --prefix server

# Offline fixture validation
npm run test:seed --prefix server

# Full suite, including temporary MongoDB replica sets
npm test --prefix server

# Frontend checks
npm run lint --prefix client
npm run build --prefix client
```

`mongodb-memory-server` downloads a MongoDB executable when one is not cached; its databases use temporary disk storage. The full suite needs local port access and a usable MongoDB binary, but does not use the application's Atlas database. If download/version checks fail, an installed compatible binary can be selected explicitly:

```sh
MONGOMS_SYSTEM_BINARY=/path/to/mongod npm test --prefix server
```

The last successful run used `/usr/local/bin/mongod` version 7.0.35 instead of the runner's requested 8.2.6. Compatibility with that requested version has not been separately verified.

### Representative automated tests

| Test | Expected result | Source |
| --- | --- | --- |
| Active login for each of the five roles | Correct safe user returned, eight-hour JWT issued, session/profile restored | [auth.test.js](server/tests/auth.test.js) |
| Wrong password, unknown/inactive account, role/domain mismatch | Same `401` login rejection | [auth.test.js](server/tests/auth.test.js) |
| Expired/malformed/unsupported-algorithm token | Session/profile access rejected | [auth.test.js](server/tests/auth.test.js) |
| Account deactivated after login | Existing session rejected on subsequent request | [auth.test.js](server/tests/auth.test.js) |
| Deadline boundary | Allowed at the exact instant; blocked immediately afterward | [admin.test.js](server/tests/admin.test.js) |
| Ended academic-term edits | Every edit rejected without changing data | [admin.businessRules.test.js](server/tests/admin.businessRules.test.js) |
| Course credit/contact-hour mismatch | Creation/edit validation rejects inconsistent values | [admin.test.js](server/tests/admin.test.js) |
| Student directory search and pagination | Correct students and usable detail IDs returned without credentials | [studentDetail.test.js](server/tests/studentDetail.test.js) |
| Student detail permissions | Staff can read; Administrator cannot assign advisors | [studentDetail.test.js](server/tests/studentDetail.test.js) |
| Advisor concurrent reassignment | Stale change rejected; schedule/history preserved | [advisorManagement.test.js](server/tests/advisorManagement.test.js) |
| Advisor email failure | Roster change retained and `emailSent: false` reported | [advisorManagement.test.js](server/tests/advisorManagement.test.js) |
| Schedule template publication and assignment | Invalid components, overlaps, stale mappings, and capacity conflicts rejected; seat counts/history updated atomically | [scheduleTemplate.test.js](server/tests/scheduleTemplate.test.js) |
| Development fixture | Stable users, hashed passwords, and no non-user fixtures | [seed.test.js](server/tests/seed.test.js) |

### Opt-in integration test against the configured database

```sh
cd server
npm run test:integration
```

Unlike the full isolated suite, this command connects to `MONGO_URI`, creates uniquely named QA records, exercises persistence and reference/deadline protections, and deletes the exact records it created in cleanup. Use a dedicated development database and review [admin.integration.test.js](server/tests/admin.integration.test.js) before running it. It is not executed automatically by `npm test`.

### Manual browser checks

Check each role's destination, `/profile` and `/account` redirects, refresh persistence, unauthorized direct URLs, wrong-password/inactive-account behavior, logout, network-failure retry, staff student search/detail navigation, and current admin forms. Check mobile layouts and keyboard navigation as features are added. The Screenshots section records current UI views, not Postman test screenshots or proof of every workbook requirement.

## How to Use

1. Start the API and client, then open `/login`. Use an existing active account; there is no sign-up.
2. Administrators arrive at `/admin/academic-terms`. Use the sidebar for course catalogue, students, and your profile. Create/edit terms or catalogue courses using their forms; linked courses cannot be deleted.
3. Coordinators arrive at `/coordinator/students`. Search by name/email/student ID, filter by student type, and select **View details**. Use **Advisor management** for roster changes and **Student advisor management** for assignments. Open **Schedule templates** to create/edit a cohort timetable and map matching normal students once offerings are published. These actions can modify the database; roster changes can send emails when SMTP is configured.
4. Advisors arrive at `/advisor/dashboard`; students arrive at `/student/dashboard`. Open your profile to view applicable account/academic details. An advising student's assigned advisor is shown there.
5. `/profile` and `/account` direct each user to their own profile. Use **Sign out** to clear the local session. After a reload, the app validates the saved token with the server before displaying protected pages.

## Contribute

1. Read the relevant workbook requirement and agree on ownership with the team. Keep the feature's UI, API, and database behavior consistent.
2. Sync `main` and create a branch named for the feature, such as `feat/password-reset` or `fix/student-filters`; avoid branches named after people.
3. Make focused changes and meaningful commits. Use descriptive titles such as `feat(auth): add OTP password reset`, `fix(profile): correct role redirect`, or `docs: update project guide`.
4. Add meaningful tests for behavior changes, run the relevant suite, and check frontend lint/build when affected.
5. Update this README's status, feature list, API references, screenshots, and known issues whenever the documented behavior changes.
6. Open a pull request into `main` with the problem, resulting behavior, requirement numbers, validation, and limitations. Obtain team review and use a regular merge; avoid rebasing shared work or force pushing.
7. Keep secrets out of commits. Do not reset shared database data or run shared-database integration tests without coordinating with the team.

Course requirements include at least **three meaningful commits per member per sprint**, a working integrated version on `main`, weekly reports on the `REPORTS` branch, and AI chatlog submission. Follow the current CMS instructions and team process; a README does not replace those deliverables. The ignored `/documentation/` folder remains a local draft pending team agreement, so essential setup information is included here.

## Credits

- **Commandos Expanded team:** implementation and review contributions are recorded in the [repository's contribution history](https://github.com/Advanced-Computer-Lab-2026/Commandos-Expanded/graphs/contributors). This history is the current source for attribution; the team should add its agreed full roster/roles before final submission.
- **GUC Advanced Computer Lab teaching team:** project brief, evaluation rubric, supplied University Scheduling System Requirements workbook, and curriculum context. The README follows section 6.3.3 of the supplied `CSEN704 - ACL Course Information (Project)-1.pdf`.
- **Supplied architecture reference:** `GUC Advising System - MongoDB Schema Design & Architecture.pdf` informed the project context; current executable schemas are in `server/models`.
- **README structure:** the [Great Learning README guide](https://www.mygreatlearning.com/blog/readme-file/) linked by the course brief.
- **Technical references:** [React](https://react.dev/), [React Router](https://reactrouter.com/), [Express](https://expressjs.com/), [Mongoose](https://mongoosejs.com/docs/), [MongoDB transactions](https://www.mongodb.com/docs/manual/core/transactions/), [Vite](https://vite.dev/guide/), [bcryptjs](https://github.com/dcodeIO/bcrypt.js), [jsonwebtoken](https://github.com/auth0/node-jsonwebtoken), and [Nodemailer](https://nodemailer.com/).
- **AI assistance:** Codex assisted with implementation, tests, integration, and documentation. Team members remain responsible for understanding/reviewing their contributions and submitting the required chatlogs.

Each contributor must add any other tutorials, repositories, articles, or YouTube videos they actually used. No unverified external sources or contributor identities are asserted here.

## License

**Repository license: not yet agreed by the team.** There is currently no root `LICENSE` file. `server/package.json` declares `ISC`, but that metadata alone does not establish a complete, consistent license for the entire repository. Until the team chooses and adds one, do not describe this project as MIT/Apache-licensed or assume permission to redistribute it.

Third-party dependencies retain their own licenses. The following identifiers were checked in installed package metadata; their full terms are included with the packages:

| Dependency | License |
| --- | --- |
| React, React DOM, React Router, Express, Mongoose, Vite, Axios, jsonwebtoken, ESLint | MIT |
| Lucide React | ISC |
| bcryptjs | BSD-3-Clause |
| Nodemailer | MIT-0 |
| dotenv | BSD-2-Clause |
| multer, csv-parser, pdfkit | MIT |

MongoDB and any external service have their own applicable terms; consult the distribution/provider documentation. No Stripe integration is implemented or claimed. Before final submission, agree on the repository license, add its full text, resolve inconsistent metadata, and review notices for all shipped dependencies/assets.

### In-app notifications and schedule viewing

The [Sprint 2 review bugfixes](server/SPRINT2_REVIEW_FIXES.md) add settlement/final-validation hour checks, bachelor companion enforcement, current graduation-plan acceptance validation, earlier-semester repeat support, chronological term duplication and complete staff payment-attempt history. Student payment pages display per-hour rates and actual reversed sandbox statuses. See that document for verification and deferred provider inspection.

Requirements 116/117/122/123 provide student Google Calendar connections, processed-schedule reconciliation, recipient-scoped workflow notifications, a Coordinator Pending work dashboard and automatic advising processing/reopening history. Lifecycle actions 80–82 and financial reversal 102 are integrated. Reopening hides student schedule details until review-ready again; the dashboard distinguishes reopened drafts and completed financial reversals from unresolved settlements. Google credentials and live consent verification are configured separately. See [calendar and workflow integration](server/CALENDAR_AND_WORKFLOW_INTEGRATION.md) for setup, tests and limitations.

Requirements 118/120/121: background jobs send probation warnings from semester-tagged academic counters and in-app deadline reminders for assigned, unprocessed advising schedules. Active coordinators receive transactional submission notifications for graduation plans, exit-exam, mandatory-removal, extra-hours and student financial-reversal requests. Students can request reversal of their own eligible receipt/deferred charge; staff decide with a note through Financial records. Approved paid reversals credit the wallet; deferred cancellations do not. See [notification workflow documentation](server/NOTIFICATION_WORKFLOWS.md) for academic-data ownership, SMTP setup and reminder timing. [Payment setup](server/PAYMENT_SANDBOX_SETUP.md) covers hosted Paymob test checkout and the separate development simulator.

Requirement 119: assigning or reassigning an advising student creates an unread in-app notification for the new advisor, linked to the student's advising details. Assignment, activity history and notification are saved in one MongoDB transaction, requiring Atlas or a replica set. Rejected or unchanged assignments create no notification. Slot-change submission and withdrawal now notify the currently assigned active advisor and link to the slot-change queue, transactionally with the request transition. Existing assignments and requests are not backfilled.

The notification bell refreshes on opening, on explicit refresh, and every 60 seconds while the page is visible. It shows loading and retry states, supports keyboard navigation and Escape dismissal, and opens local notification links after marking them read. Notification pages contain 20 items, with the unread badge counting all unread items, including other pages.

`GET /api/notifications?page=1&limit=20` returns `{ items, total, unreadCount, page, limit }`. Both mark-read endpoints use the authenticated recipient; malformed IDs return 400 and missing or foreign notifications return 404. Standard group assignment creates a Schedule Processed notification in the same MongoDB transaction as the schedule and activity history. Advisor assignment also creates its notification transactionally as described above. Other event categories require integration when their workflows are implemented.

`GET /api/eligible-swaps/eligible-swaps?page=1&limit=20` returns `{ items, total, page, limit }`. MongoDB matches the current-term processed Standard schedules by their exact course set, excludes the student's current group, and returns one representative timetable per named group before pagination. This endpoint previews candidate groups; it does not execute a swap.

### Offering capacity and catalogue CSV imports

Offering slots display maximum, assigned and remaining capacity. Assignment counts are maintained by scheduling; administrators cannot overwrite them or reduce maximum capacity below current assignments. Stale offering edits require reloading. The same course may be offered once per academic term.

In the administrator course catalogue, select a CSV and choose **Preview import** to validate rows without saving. Review the course codes, credits, semester, season and prerequisites, then choose **Confirm import**. Confirmation revalidates and inserts the complete file transactionally. Duplicate codes in the file or existing catalogue are rejected rather than overwritten.
