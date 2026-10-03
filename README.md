# Commandos-Expanded

## Login (Requirement 1)

Sign in at `/login` with an existing active GUC account. There is no signup.
Staff accounts use `@guc.edu.eg`; Normal and Advising Students use
`@student.guc.edu.eg`. The API rejects role/domain mismatches, inactive accounts
and invalid credentials with the same login error.

Successful login routes Administrators to `/admin/academic-terms`, Coordinators
to `/coordinator/students`, Advisors to `/advisor/dashboard`, and both student
types to `/student/dashboard`. The existing main-branch dashboards, profiles,
student directories and advisor assignments are preserved. `/profile` and
`/account` redirect to the signed-in user’s profile using the verified session.

The shared AuthProvider restores a saved session through `/api/auth/me` after a
refresh. Route guards prevent access to another role's pages. Backend middleware
reloads the account on protected requests and checks role/active status; frontend
guards do not replace API authorization. A rejected session clears the local
token and returns to login. Temporary server/network failures offer retry without
discarding the stored session. Signing out clears the browser token; it does not
revoke a JWT already issued to another client.

Set a private, random `JWT_SECRET` in ignored `server/.env` before starting the
backend. Tokens expire after eight hours. The frontend stores the bearer token in
`localStorage` and sends it using the existing Axios client. Never commit secrets.
Password reset (Requirement 2) and account activation controls (Requirement 10)
are not implemented by this login feature.

If macOS AirPlay occupies port 5000, set `PORT=5001` in `server/.env` and
`VITE_API_URL=http://localhost:5001/api` in ignored `client/.env`, then restart both
servers. Keep `CLIENT_URL` aligned with the frontend origin, normally
`http://localhost:5173`.

Run `npm run test:auth --prefix server` for database-free login/session tests.
The full server suite uses isolated MongoDB test instances; when using an installed
MongoDB executable, run `MONGOMS_SYSTEM_BINARY=/path/to/mongod npm test --prefix server`.
Neither test command needs to write to the shared application database.

## Academic administration (Requirements 16–21)

Run `npm run dev` from the repository root after `npm run install:all`.
The admin pages are at `/admin/academic-terms` and `/admin/course-catalogue`.
Sign in at `/login` using an active Administrator account in the existing User
collection. The shared login/session flow provides the JWT integration these
pages need; it does not implement password reset or signup. See the login section
above for local environment and port settings.

### API

All administration endpoints require an active Administrator bearer token.
List responses contain `items`, `total`, `page`, and `limit` (maximum 100).

| Requirement | Endpoint |
| --- | --- |
| 16: create term | POST /api/academic-terms |
| 17: read/edit term | GET, PATCH /api/academic-terms/:id |
| List terms | GET /api/academic-terms?search=&season=&page=1 |
| 18: create course | POST /api/course-catalogue |
| 19: list/detail | GET /api/course-catalogue; GET /api/course-catalogue/:id |
| 20: edit course | PATCH /api/course-catalogue/:id |
| 21: delete course | DELETE /api/course-catalogue/:id |
| Login/session | POST /api/auth/login; GET /api/auth/me |

Course filters are `search`, `courseType`, `major`, and `offeringSeason`.
Edits and deletes accept the original `updatedAt` to detect stale UI records.
The UI supplies it automatically. Course details populate prerequisite ObjectIds;
prerequisiteCodes are maintained by the service rather than accepted from clients.
Course and AcademicTerm retain their existing schema fields and collections.
Changing a term's season/year updates its CourseOffering copies in a transaction.

### Rules and assumptions

- The source workbook's Functional Requirements rows 17–22 specify the six features.
  The supplied screenshot was unavailable; the implementation follows the requested
  white/pale-blue administration design.
- Term dates are calendar days. Deadline inputs use the browser's local timezone,
  are stored as UTC instants, and block actions strictly after the selected instant.
  Teaching dates must be ordered within the term; deadlines may precede term start
  but cannot exceed the end of the term's final UTC day.
- Term names are unique according to the existing index. Academic years use
  consecutive YYYY/YYYY values. The existing isCurrent flag is displayed but not
  changed by these requirements.
- Course codes use the existing uppercase/trim/unique rules. Semester is 1–8,
  credits are positive, contact hours nonnegative, and totalHours is derived.
  Credit hours must equal lecture + tutorial + lab hours on both creation and edit.
  Every term edit is blocked after the original term end date's final UTC calendar
  day, including attempts to extend the end date or change deadlines. Term forms
  are read-only for ended terms; the API also enforces this rule.
  Prerequisites must exist and cannot be repeated, self-referential or cyclic.
- Requirement 21 specifies no cascade policy. Deletion is permanent for unused
  courses; linked courses return 409 to preserve schedules, offerings, prerequisites,
  requests, graduation plans and student history. Historical course-code snapshots
  remain unchanged on catalogue renames; live prerequisite caches are refreshed.
- Schedule and SwapRequest have deadline hooks for saves, query updates,
  insertMany and bulkWrite. Standard schedules are unaffected; swap withdrawal
  and expiry remain possible after the deadline. No schema fields were changed.
  The existing advising/swap UI and route handlers are empty and remain outside
  this feature. Future handlers should also call assertTermActionAllowed immediately
  before acting, using the term resolved from the authoritative schedule/request.
  Raw MongoDB collection writes bypass Mongoose hooks.
- Transactions require MongoDB Atlas or a replica set. Catalogue transactions
  serialize edits involving shared prerequisites. Other teams' writers must also
  validate references; MongoDB itself does not provide foreign-key constraints.

### Explicit development seed

From `server`, run `npm run seed` deliberately when ready. Its fixtures now contain
only 36 development users; all non-user seed datasets are empty. Matching users
are reused without updates. Removing fixtures does not delete previously inserted
live data. No collections are cleared or dropped. It does not run at startup and
is disabled in production.

Use `npm run seed:verify` for read-only database validation and `npm run test:seed`
for offline fixture tests. See [the seed guide](server/scripts/SEED_DATA.md) for
the complete development account list, roles, test cases and shared-database
safeguards. These are demonstration records,
not an official complete curriculum import or real student records.

### Verification

- `npm test --prefix server`: validation, deadline boundaries, safe error responses,
  malformed JSON and unauthenticated access; does not require MongoDB.
- From `server`, `npm run test:integration`: explicitly uses the configured database.
  Creates randomly named QA records, checks API persistence, duplicate/stale writes,
  prerequisite cycles/cache changes, deletion protections and model-level deadlines.
  Finally deletes only the exact IDs created by that run.
- `npm run lint --prefix client` and `npm run build --prefix client`.

Browser verification exercised login, both term operations and all course CRUD,
refresh persistence, details/prerequisites, search, invalid forms, double submission,
reference-protected deletion, server failure/retry, and desktop/mobile rendering.
Temporary browser-test accounts and data are removed afterward. The separate,
explicit seed provisions development accounts and data for other teams' workflows;
it does not implement those unfinished handlers or pages.

### Changed-file inventory

Created:

- Backend: `controllers/academicTermController.js`, `controllers/courseCatalogueController.js`,
  `routes/academicTermRoutes.js`, `routes/courseCatalogueRoutes.js`,
  `services/academicTermService.js`, `services/courseCatalogueService.js`,
  `middleware/adminErrorHandler.js`, `utils/adminValidation.js`,
  `utils/termDeadlineHooks.js`, `tests/admin.test.js`, `tests/admin.integration.test.js`.
- Frontend API: `api/academicTermApi.js`, `api/courseCatalogueApi.js`, `api/authApi.js`.
- Frontend pages: `pages/admin/AcademicTermsPage.jsx`, `pages/admin/CourseCataloguePage.jsx`.
- Admin components: `AdminLayout.jsx`, `CreateTermModal.jsx`, `EditTermModal.jsx`,
  `CreateCourseModal.jsx`, `EditCourseModal.jsx`, `CourseDetailModal.jsx`,
  `DeleteCourseDialog.jsx`, `CourseCatalogueTable.jsx`, `TermForm.jsx`, `CourseForm.jsx`,
  `Modal.jsx`, `RecordModal.jsx`, `ResourceState.jsx`, `adminHooks.js`, `admin.css`.

Modified:

- `client/index.html`, `client/src/App.jsx`, `client/src/api/axiosClient.js`,
  `client/src/pages/auth/LoginPage.jsx`.
- `server/server.js`, `server/package.json`, `server/scripts/seed.js`,
  `server/controllers/authController.js`, `server/routes/authRoutes.js`,
  `server/middleware/auth.js`, `server/middleware/roles.js`,
  `server/models/Schedule.js`, `server/models/SwapRequest.js`.
- This README. No environment files or lockfiles were changed.

Admin API persistence uses `academicterms` and `courses`; related term edits can
update `courseofferings`. Login reads `users`. The explicit seed populates only
`users`. Deadline hooks apply to `schedules` and `swaprequests`.
Other referenced models are read for safe course-deletion checks.
