# Sprint 3 UI/UX audit and approval proposal

Audit date: 12 October 2026. Application: Commandos Expanded, GUC university scheduling system.

**Status: audit only; application implementation is awaiting user approval.** No frontend or backend source, API contracts, database schemas, application records, roles or permissions were changed. This report is the only added repository file. The production build generated ignored build artifacts; test output was saved in the temporary directory.

## 1. Evidence and limits

Evidence labels used below:

- **Executed:** a command or HTTP request was actually run and its result inspected.
- **Source:** behavior or styling identified in the current repository. This establishes an implementation finding, but does not prove the rendered interaction.
- **Pending:** browser, persistence or external-service behavior still requiring verification.

The repository was clean at the start. No applicable AGENTS.md was found in the repository or checked ancestor directories. Installed client/server dependencies were present.

The frontend was started at `http://localhost:5173`. The existing API at `http://localhost:5000/api/health` responded successfully. Read-only API checks were sent through the frontend's `/api` proxy. Only documented fictional development/evaluation credentials were used; tokens and credentials were not saved in this report. No seed, repair, population, reset, account-status, advisor-assignment, import, schedule-edit or notification-write operation was performed against the application database.

**Browser limitation:** the browser connector returned `Browser is not available: iab`; discovery returned no available browsers or apps. The native computer-use helper also failed because its native pipe was unavailable. Consequently, there are no new rendered screenshots, viewport checks, keyboard checks, screen-reader checks or browser end-to-end results. Historical README screenshots were not treated as current evidence. This is a source and API audit with executed build/test checks, not a completed visual usability assessment.

**Test limitation:** the default backend suite was attempted but MongoDB fixtures could not create `C:\Users\hp\.cache\mongodb-binaries` under the sandbox (`EPERM`). An elevated rerun was requested and declined. The database-dependent suite is therefore unverified in this environment. A separate targeted run using tests that can execute without that cache completed: **192 tests, 191 passed, 1 failed**. Its failure is described in F16.

## 2. Project, routes and previous functionality

### Architecture and conventions

- React 19, React Router 7, Vite, JavaScript ES modules; Axios and Lucide icons. No additional dependency is needed for the proposed initial improvements.
- `client/src` contains 94 JSX files, 34 JavaScript files and 9 CSS files, plus assets. Some files are empty or no longer routed.
- `App.jsx` defines public authentication pages, role-protected nested workspaces, profile/account redirects and a catch-all home redirect.
- `AuthContext.jsx` stores the JWT in localStorage, restores a session through `/auth/me`, responds to matching authenticated 401 responses, handles cross-tab storage changes and guards stale authentication requests with a generation counter.
- `ProtectedRoute.jsx` gates routes by authenticated role. Backend authentication reloads account access and session version; role middleware remains authoritative.
- Shared Axios client: `/api` by default, 15-second timeout, bearer-token interceptor. Vite proxies `/api` to port 5000. Endpoint wrappers are grouped by feature in `src/api`.
- State is predominantly local React state. `useResource`, `useSubmission`, `useAdvisingResource` and `useDeadline` provide shared fetching/submission/deadline behavior. Some pages implement their own asynchronous state.
- Existing visual identity: white/light-blue surfaces, restrained blue primary actions, Segoe UI/system typography, rounded bordered cards, sidebar navigation, tabular data and native dialog-based forms. Preserve this identity.
- `admin.css` supplies most common layouts, controls, forms, alerts and tables. Advising, templates, notification and timetable styles supplement it. Many inline styles override common rules. `index.css` retains Vite-era global styling and automatic dark-mode variables; the main shells explicitly use a light color scheme.
- Express/Mongoose backend: routes, controllers, services, middleware, models and validation utilities. Several writes use timestamps/version fields and database transactions. UI improvements must preserve these payloads and protections.

### Active route and workflow inventory

| Area / roles | Routes / pages | Existing user-facing workflows and important components |
|---|---|---|
| Public | `/login`, `/reset-password` | Existing-account sign-in; email OTP request/resend; change email; password confirmation; return to sign-in. `LoginPage`, `ResetPasswordPage`, `SessionStatus`. No public registration route exists. |
| Shared authenticated | `/`, `/profile`, `/account`, role-specific `/profile` | Role landing redirects, own profile, session restoration, sign-out, notification list/read actions. `AuthProvider`, `ProtectedRoute`, `AdminLayout`, `CoordinatorLayout`, `UserProfileCard`, `NotificationBell`. |
| Administrator | `/admin/academic-terms` | Search/filter/paginate terms, create/edit calendar dates and deadlines, ended-term restrictions. `TermForm`, create/edit modals, `RecordModal`, `Pagination`. |
| Administrator | `/admin/course-catalogue` | Search/type/major/season filters, details/create/edit/delete, prerequisite selection, CSV preview and confirmation. `CourseCatalogueTable`, `CourseForm`, details/delete/import dialogs. |
| Administrator | `/admin/course-offerings`, `/new`, `/edit/:id` | Select term/course, create a three-step offering, select instructors/eligibility, build slots, view details/capacity, edit/delete slots, publish/unpublish and bulk publish. Wizard pages re-export `CreateOfferingModal` and `EditOfferingModal`; these are full pages despite their names. |
| Administrator | `/admin/users` | Search/filter/paginate all five account roles; activation/deactivation confirmation; stale-record recovery; self-deactivation prevention. `UserAccountsPage`, `AccountStatusDialog`. |
| Administrator / Coordinator | `/{role}/students`, `/students/:id` | Search by name/email/ID; type, major, semester, standing, advisor, workflow, blocking and account filters; student detail/activity; coordinator advisor assignment; administrator account access. `StudentDirectoryPage`, `StudentFilterPanel`, `StudentDirectoryTable`, `StudentDetailHeader`. |
| Administrator / Coordinator / Advisor | `/{role}/student-schedules`, `/students/:id/schedule` | Paginated current-term schedule cards, student timetable, meeting-detail dialog. `StaffStudentSchedulesPage`, `StudentSchedulePage`, `TimetableGrid`. |
| Coordinator | `/coordinator/advisors`, `/student-advisors` | Add/remove advisor roster membership; removal by email and confirmation; assign/reassign student advisors; report email delivery outcome. `AdvisorAssignments`, `AddAdvisorModal`, `AssignAdvisorModal`, removal dialogs. |
| Coordinator | `/coordinator/schedule-templates` | Filter/list/create/edit draft or published cohort templates; select eligible course slots; assign/reassign a matching normal student and tutorial. `TemplateForm`, `AssignStudentGroupModal`. |
| Advisor | `/advisor/dashboard`, `/advising-students`, `/advising-students/:id` | Account overview; advising roster with search, advisor/major/reason/workflow/pending-request filters; my assigned students; advising detail, mandatory retakes, saved schedule context and submitted preferences. |
| Advisor | `/advisor/students/:id` | General student details. `/advisor/students` redirects to the advising roster. Detail links provide schedule/history/transcript destinations. |
| Coordinator / Advisor | `/{role}/students/:studentId/history`, `/transcript` | Student academic summary, completed/current/remaining courses; attended-year transcript and PDF. `AcademicHistoryPage`, `TranscriptPage`, `TranscriptPanel`. Coordinator's `/advising-students` redirects to Students, and `/advising-students/:id` uses student details. |
| Both student roles | `/student/dashboard`, `/registered-courses`, `/schedule`, `/profile` | Account/academic overview, registered courses/hours, assigned component details, own timetable, processed-schedule PDF and print controls, profile. |
| Advising Student | `/student/history`, `/transcript`, `/preferences`, `/wallet` | Own academic records/transcript/PDF, ranked scheduling preferences with deadline enforcement, wallet balance and ledger. |
| Normal Student capability | `/student/swap` | Preview eligible group/tutorial timetables; not execution of a swap. UI route currently sits inside the guard for both student roles, while the backend allows Normal Students only. |

The top-level coordinator guard also permits Administrators, with nested Coordinator-only guards for restricted features. Preserve these existing distinctions; do not broaden access while cleaning navigation.

### Existing functionality boundaries

The current mounted APIs expose administration, advisor assignments, template assignment, schedule viewing/export, academic-history/transcript reads, preference saving, wallet reads and notification actions. Source files/models alone do not establish complete features. In particular:

- The swap page previews groups; no mounted swap-submission workflow was established.
- `DraftContext` displays persisted advising schedules; it does not implement full draft creation/review/approval/processing.
- Wallet reads do not establish payment-gateway functionality.
- No registration page, profile-edit form, graduation-plan workflow or external integration was established in the active UI.
- `StudentHomePage` and `AccountPage` are not selected by current `App.jsx`; `AdminDashboard` and `MySchedulePage` are empty. Common `Navbar`, `Sidebar` and `BackButton` files are empty. Do not confuse these with active functionality or delete them during this UI pass.
- The README's sprint/build claims are historical and partially inconsistent with the current code and live data. This audit uses current evidence instead.

## 3. Executed baseline

| Check | Executed result | What this proves / does not prove |
|---|---|---|
| `npm.cmd run build --prefix client` | **Passed**; 2,067 modules transformed. Main JS bundle 583.98 kB, gzip 163.02 kB; warning for chunk above 500 kB. | Production compilation succeeds. Does not verify rendering or usability. |
| `npm.cmd run lint --prefix client` | **Failed: 5 errors, 1 warning.** | Baseline lint is not clean. Locations below. |
| `npm.cmd test --prefix server` | **Not a passing suite**; database fixtures hit MongoDB cache `EPERM`. Elevated rerun declined. | Database-dependent workflows cannot be claimed verified by this run. |
| Targeted existing tests, command below | **192 tests: 191 pass, 1 fail.** | Executed authentication HTTP mocks, validation and utility/source checks; one genuine assertion failure. Does not replace MongoDB integration or browser tests. |
| Local API health | HTTP 200. | API process reachable. Authenticated reads below also exercised persistence reads. |
| Development frontend / API proxy | Vite started at 5173; requests through `/api` reached the running backend. | Development serving/proxy available; no visual render verified. |
| Browser connector | No browser/app surfaces; native helper pipe unavailable. | Browser testing unavailable in this session. |

PowerShell initially resolved `npm` to blocked `npm.ps1`; invoking `npm.cmd` worked without changing execution policy.

Lint findings:

- `CreateOfferingModal.jsx:94`: synchronous state update in an effect.
- `EditOfferingModal.jsx:123`: synchronous state update in an effect.
- `StudentSearchBar.jsx:1`: unused React import.
- `CourseOfferingsPage.jsx:73`: state update through a loader called in an effect; missing loader dependency warning at line 74.
- `StaffStudentSchedulesPage.jsx:38`: state update through a loader called in an effect.

Targeted test command, from `server`:

```powershell
node --test tests/auth.test.js tests/seed.test.js tests/semesterSeason.test.js tests/offeringValidation.test.js tests/courseOfferingValidation.test.js tests/offeringComponents.test.js tests/offeringSlotEditor.test.js tests/offeringSlotValidation.test.js tests/slotMajor.test.js tests/offeringTracks.test.js tests/templateSlots.test.js tests/advisingRules.test.js
```

Raw targeted output: `%TEMP%/commandos-sprint3-offline-tests.log`. There is no client `test` script or configured frontend browser/component test runner. Some server tests import frontend utilities or inspect frontend source; those are useful but are not rendered UI tests. Additional test files exist outside the default server test script, so `npm test` alone does not cover every repository test.

### Live API checks performed through the client proxy

All checks below used actual HTTP responses from the running API, not fabricated data.

| Role / case | Observed results |
|---|---|
| All five roles | Fictional fixture login, `/auth/me`, `/profile/me` and notification-list requests returned 200. One documented Normal Student fixture returned 401; a separate documented evaluation fixture authenticated successfully. No password was reset. |
| Administrator | Accounts, terms, catalogue, course offerings, student directory and staff schedule list returned 200. Catalogue returned 85 records; terms returned 5; paginated account/directory metadata were present. |
| Coordinator | Student directory, advisor list, template list/options and advising roster returned 200. Student detail and academic history for an advising fixture returned 200. |
| Advisor | Advising roster, advising student detail and academic history returned 200; user-account administration returned 403. |
| Advising Student, processed schedule fixture | Own history, transcript years, annual transcript, preferences, wallet, registered courses and timetable returned 200. Registered courses contained 5 courses with `canExport: true`, and schedule status was Processed. |
| Advising Student exports | Schedule PDF returned 200 with `%PDF-` signature and 4,339 bytes; transcript PDF returned 200 with `%PDF-` signature and 2,228 bytes. Schedule print endpoint returned 200 with HTML content. Browser download/print behavior and PDF visual layout were not tested. |
| Normal Student without a current schedule | Registered-course endpoint returned 200 with 0 courses. Timetable returned 404, `No schedule is available for the current term.` Eligible swaps returned 404 because a current schedule is required. These are expected data states, not backend defects. |
| Role denial examples | Unauthenticated account listing returned 401. Normal Student own academic-history and wallet requests returned 403. |

These checks do not prove every authorization combination, cross-student ownership case or write operation. Isolated auth tests exercised all five role logins, invalid credentials/tokens, safe session restoration and revoked/deactivated-session behavior with mocked database lookups.

## 4. Estimated rubric score

**Provisional estimate: 70/100, with low confidence for visual/browser-dependent categories.** A plausible assessment range is 62–78 until rendered testing is available. The assigned product manager's assessment is subjective; these are not awarded marks. The same finding can affect several categories, and improvement estimates must not be added independently.

| Requirement | Maximum | Current estimate | Current status and supporting evidence |
|---|---:|---:|---|
| Information Architecture | 20 | 15 | Role workspaces, headings, grouped forms and filters exist. Wide 13-column directory, scattered detail actions, duplicated page padding and weak dashboard task hierarchy hinder discovery (F01, F02, F03, F11). Visual balance pending. |
| Feedback and Responsiveness | 5 | 3 | Shared states and several busy/success controls are good. Silent offering-option failures, inconsistent retry paths and unguarded publish actions remain (F04, F05, F07). |
| Navigation Is Reversible | 5 | 3 | Native dialogs and many Cancel/Back links exist. History depends on `navigate(-1)`; create-offering lacks a workflow Cancel; swap lacks an explicit return to own schedule; drafts lack protection (F03, F06, F08). |
| Learnability | 5 | 4 | Familiar menus and labelled primary forms. Misleading profile-management language, unnamed search fields and long template instructions need correction (F09, F11). |
| Visibility | 5 | 3 | Active NavLinks, statuses and meaningful titles exist. Low declared text contrast, missing stable page titles on error/loading paths and unsupported CSS tokens reduce visibility (F04, F09, F10, F12). |
| Efficiency | 5 | 3 | Search/filter/pagination and reusable dialogs exist. Returning to results resets filters/page; oversized directory, missing dashboard shortcuts, and load-more retry replacement add work (F01, F11, F13, F14). |
| Design for Errors | 10 | 6 | Backend validation, destructive confirmations, stale-version handling and OTP controls are strong foundations. Unsaved-data loss risks, silent failures and incomplete immediate submission locks remain (F04–F08). |
| Satisfaction | 5 | 4 | Restrained shared academic styling, consistent major surfaces. Mixed controls, dense wide lists and inaccurate copy need polish; actual satisfaction not user-tested (F01, F02, F10, F11). |
| UI Elements | 10 | 7 | Shared buttons, forms, native dialogs and tables exist. Undefined `btn-*` classes, inline variants, search names and custom-dialog focus behavior remain inconsistent (F09, F10). |
| Professional Appearance | 10 | 7 | Existing palette and typography provide a professional base. Fixed columns, pale small text and excessive nested padding are risks (F01, F02, F10, F12). Rendered mobile/desktop verification pending. |
| Smooth Application Flow | 20 | 15 | Build and many targeted tests/read-only APIs work. Lint fails; seed assertion fails; persistence writes and browser regression suite unverified (F15, F16, F17). |
| **TOTAL** | **100** | **70** | **Evidence-limited estimate. No category receives full marks.** |

## 5. Findings and proposed solutions

Severity meanings: Critical = demonstrated major failure or severe loss affecting core workflows; High = substantial grading/workflow/accessibility risk; Medium = meaningful usability/consistency issue; Low = localized polish or future scalability. No Critical defect is asserted without sufficient runtime evidence. Complexity: Small = focused local change; Medium = several coordinated frontend changes; Large = broader testing/environment work. All proposals below await approval.

### F01 — Directory information architecture and action discoverability

- **Severity / evidence:** High, Source. `StudentDirectoryTable.jsx:109` defines 13 columns; `admin.css:128` imposes `min-width:1800px`. Action links are in the far-right column. Multiple filters appear before search/results. At typical content widths this requires extensive horizontal travel, although local table scrolling is already provided.
- **Affected:** Administrator and Coordinator student directories; shared directory table/filter styles.
- **Rubric impact:** Information Architecture (20), Efficiency (5), Visibility (5), Professional Appearance (10). One of the highest-return changes.
- **Proposal:** Group identity/contact fields, make essential status/advisor/actions easier to scan, and provide a compact small-screen presentation or expandable secondary details. Preserve every currently displayed field and filter. Put search, results count and clear-filter actions in a coherent hierarchy; retain full details access.
- **Complexity / risk:** Medium; moderate risk of hiding required fields or changing action targets. Validate complete field parity, both roles, existing filters/pagination and detail/history/transcript links before accepting.

### F02 — Fixed layouts and duplicate page spacing

- **Severity / evidence:** High, Source; rendered severity Pending. Create/edit offering components use inline `gridTemplateColumns: '1fr 350px'` at lines 257/198 and render another `.admin-main` inside the layout's main. Swap uses a fixed 220px side panel plus a second column (`SwapSchedulesPage.jsx:39`). Catalogue/account toolbars do not generally wrap (`admin.css:101`). Academic history and schedule pages add further 24px padding.
- **Affected:** Offering create/edit, swap preview, history, schedule, catalogue/accounts toolbars and action groups.
- **Rubric impact:** Information Architecture, Professional Appearance, UI Elements, Satisfaction.
- **Proposal:** Replace these local inline layout constraints with feature-scoped responsive classes; stack panels at narrow widths; wrap controls/actions; remove duplicate page-level padding. Keep timetable/table horizontal scrolling contained within its component. Do not force complex timetables to fit by shrinking their text.
- **Complexity / risk:** Medium; low business-logic risk, moderate layout risk. Verify 360/390px mobile, 768px tablet and 1280/1440px desktop, plus zoom/reflow.

### F03 — Reliable reversal destinations

- **Severity / evidence:** High, Source. `AcademicHistoryPage.jsx:32` uses `navigate(-1)`, which has an application button but depends on browser history; direct entry can return outside the workflow. Its Back control disappears on error/loading (`:23`). `ProfilePage.jsx:54` also falls back to history when profile data is absent. Create-offering provides step Back controls but no overall Cancel/return action. Swap preview has no explicit return to own schedule.
- **Affected:** History, profile error/loading states, create-offering wizard and normal-student swap preview.
- **Rubric impact:** Navigation Is Reversible (5), Design for Errors (10), Information Architecture (20).
- **Proposal:** Use deterministic role/student-aware links, preserve them in loading/error states, add one workflow-level Cancel to create-offering and Back to my schedule to swap. Keep existing step Back controls. Do not add Back controls indiscriminately to top-level lists.
- **Complexity / risk:** Small–Medium; moderate route risk because advisor general detail and advising detail have different entry paths. Test direct URLs, redirects and role-specific destinations.

### F04 — Schedule errors need recoverable empty/error states

- **Severity / evidence:** High, Executed API + Source. Normal Student schedule and eligible-swap APIs correctly returned 404 for missing schedules. `studentSchedules.jsx:24` returns plain error text without title, retry or return control; `SwapSchedulesPage.jsx:39` similarly returns a red error with no explicit retry. Student detail errors provide Back but no retry.
- **Affected:** Own/staff schedule viewer, swap preview, student detail; academic-history loading/error hierarchy.
- **Rubric impact:** Design for Errors, Feedback, Navigation, Visibility.
- **Proposal:** Distinguish expected unavailable schedule from connection/server failure using existing response status/message. Show persistent page title, contextual next step, retry for recoverable failures and the correct app return link. Preserve backend 404/403 behavior and avoid treating absence as loading forever.
- **Complexity / risk:** Small–Medium; moderate risk of masking permission errors. Exercise empty, 403, 404, 500, offline and successful responses.

### F05 — Preference edits can be lost on background refresh

- **Severity / evidence:** High, Source. Preferences refresh every 30 seconds and on focus/visibility (`SchedulingPreferencesPage.jsx:80–93`). Form key includes term ID and persisted `updatedAt`. A changed server record remounts the form. `useAdvisingResource` replaces data with an error on refresh failure, so `resource.data && <PreferenceForm>` unmounts on that failure even with `keepPrevious: true`. There is no dirty-state protection.
- **Affected:** Advising Student scheduling preferences; advising resource refresh behavior.
- **Rubric impact:** Design for Errors (10), Satisfaction (5), Feedback (5), Smooth Application Flow (20).
- **Proposal:** Track form dirtiness and keep draft data stable across refresh failures. Continue refreshing deadline/availability independently so a dirty form does not leave deadline state stale. Show a newer-record notice when needed and let users deliberately reload/discard. After saving, synchronize the saved baseline without silently resetting active edits.
- **Complexity / risk:** Medium; highest regression-sensitive frontend change. Preserve priority order, text/groups, time ranges, deadline enforcement and existing API body. Test concurrent updates, refresh failure, tab focus, term change and successful/failed save.

### F06 — Unsaved changes have no safe exit handling

- **Severity / evidence:** High, Source. No `beforeunload`, `useBlocker`, `useBeforeUnload` or equivalent draft guard was found. Native modal close/Escape invokes `onClose` without checking edited values. Sidebar/sign-out, offering Cancel and wizard navigation can discard edits. Template cohort changes deliberately clear course/slot selections (`TemplateForm.change`) with no warning.
- **Affected:** Term/course/template forms, offering create/edit/inline edits, preferences and meaningful multi-field dialogs.
- **Rubric impact:** Design for Errors, Reversible Navigation, Satisfaction.
- **Proposal:** Introduce small reusable dirty-state/confirm-discard behavior for meaningful drafts. Offer Stay / Discard, preserve deliberate step-back navigation and disable unsafe exits during submission. Use native unload protection for reload/close where applicable. Confirm cohort changes only when they actually clear existing selections. A blocker solution must be compatible with the current BrowserRouter; do not assume data-router-only APIs work here.
- **Complexity / risk:** Medium; moderate routing/modal risk. Test Cancel, Escape, sidebar links, sign-out, route entry, refresh and successful completion without unnecessary prompts.

### F07 — Offering option loading and publication feedback are incomplete

- **Severity / evidence:** High, Source. Create-offering's initial course/term loads (`:99–100`) lack failure handlers. Conflict/instructor loads often log errors only. Offering-list term loading logs an error only (`CourseOfferingsPage.jsx:60`). `togglePublish` has no per-row pending lock and uses `alert` on failure. Load errors are not consistently cleared on recovery. Bulk publish uses `Promise.all` for separate updates, so a rejection can coexist with successful updates.
- **Affected:** Offering list/create/edit, instructor picker, publication toggle and bulk publication.
- **Rubric impact:** Feedback, Design for Errors, Visibility, Smooth Application Flow.
- **Proposal:** Add explicit loading/error/retry states for necessary options, disable dependent actions until loaded, preserve entered data on failure, add per-row publish pending state and inline success/error feedback. On partial bulk failure, reload persisted records and describe the observed successes/failures; do not claim transactionality the backend does not provide. Preserve API contracts and server conflict checks.
- **Complexity / risk:** Medium; moderate race/selection risk. Verify failures/retry, rapid toggles, term changes, stale timestamps and partially successful bulk operations with disposable isolated data.

### F08 — Submission locks are inconsistent

- **Severity / evidence:** Medium, Source risk. `useSubmission` (`adminHooks.js:47`) sets React busy state but has no immediate pending ref/entry guard. Several custom mutation handlers likewise rely on disabled state after rerender. In contrast, OTP reset, account-status and schedule export already use immediate refs. Duplicate writes were not reproduced.
- **Affected:** Shared term/course/template/delete forms; preference save, import and advisor mutations; publication actions.
- **Rubric impact:** Design for Errors, Feedback, Smooth Application Flow.
- **Proposal:** Add an immediate in-flight guard to the shared submission hook and appropriate custom handlers; retain disabled UI and existing callback/error behavior. Avoid adding cancellation that suggests a server write was undone when it may already have committed.
- **Complexity / risk:** Small–Medium; moderate async lifecycle risk. Focused tests should prove two immediate submit calls issue one write and failure permits retry.

### F09 — Accessible names, modal focus and keyboard controls

- **Severity / evidence:** High, Source; browser behavior Pending. Common search select/input have no associated visible label or explicit accessible name (`StudentSearchBar.jsx:26–50`). Timetable details use a custom `section role="dialog" aria-modal="true"` without focus transfer, containment or restoration (`TimetableGrid.jsx:63–80`). Native `Modal` already has showModal/focus restoration/Escape handling and should be reused. Offering grid cells/cards support click/drag without equivalent keyboard activation; list add/edit controls provide partial alternatives. Shells have no skip link. Advisor assignment's combined select/input sit under a single label rather than individually named controls.
- **Affected:** Student search/directories/assignments, timetable detail, offering grids and workspace shells.
- **Rubric impact:** UI Elements, Learnability, Design for Errors, Navigation, Visibility.
- **Proposal:** Add explicit labels and error associations; reuse native Modal for timetable detail; provide keyboard-operable grid entry controls and labelled add/edit alternatives for drag operations. Add skip-to-main links and stable main targets. Keep notification panel semantics distinct from blocking dialogs.
- **Complexity / risk:** Medium; low API risk, moderate focus/interaction risk. Verify Tab/Shift+Tab, Enter/Space, Escape, focus return and background interaction in a real browser.

### F10 — Shared UI styles are bypassed or missing

- **Severity / evidence:** Medium, Source. Schedule and staff load-more actions use `btn-primary`; swap uses `btn-secondary`, but neither class has a definition in `src`. `var(--danger)` and `var(--text-secondary)` are referenced without definitions. Several advisor controls have separate inline sizing/colors/radii; import errors use separate markup and omit alert semantics. `ImportCoursesModal` passes a no-op close while loading but omits `busy`, leaving a visually enabled close button that does nothing.
- **Affected:** Schedule/swap/staff list buttons; offering/import errors; advisor dialogs and shared tokens.
- **Rubric impact:** UI Elements (10), Professional Appearance (10), Feedback, Satisfaction.
- **Proposal:** Use existing primary/secondary/danger styles and a few scoped variants, define required shared color tokens, align action gaps/sizes, reuse error/status styles and pass actual busy state into Modal. Retain meaningful destructive emphasis.
- **Complexity / risk:** Small–Medium; low business risk. Inspect all roles and avoid global selector changes that unexpectedly alter badges or notification controls.

### F11 — Dashboard hierarchy and copy overpromise capabilities

- **Severity / evidence:** Medium, Source. Student dashboard describes registered courses and advising status but primarily shows profile facts. Advisor dashboard's sole action card says users can manage contact information, office hours and settings (`AdvisorDashboard.jsx:118`), while ProfilePage is read-only. Fallback department text differs between its banner and card. Student advisor assignments begins at h2 without a page h1. Detail action links are separate blocks before the primary title.
- **Affected:** Student/advisor dashboards, profile, student detail and advisor assignment page.
- **Rubric impact:** Information Architecture, Learnability, Efficiency, Satisfaction.
- **Proposal:** Provide restrained links to existing primary tasks, use accurate View profile language and truthful not-recorded values, introduce one clear page heading and grouped contextual actions. Keep profile data and all existing routes. Do not invent new management functionality or academic values.
- **Complexity / risk:** Small–Medium; low regression risk, role-link checks required.

### F12 — Declared text contrast is insufficient in common styles

- **Severity / evidence:** High, Executed calculation + Source. Declared-color ratios: table headings `#8090a6` on `#f8fafd` = **3.11:1**; page descriptions `#728099` on `#f6f8fc` = **3.75:1**; helper text `#8590a2` on white = **3.23:1**. These are ordinary small text in common CSS. Primary button white on `#2663dc` = **5.38:1** and sidebar text `#607089` on white = **5.03:1**, so a complete palette replacement is unnecessary. Actual computed colors can vary with overrides and must still be inspected.
- **Affected:** Table headings, form guidance, descriptions, muted metadata and selected icon/text controls.
- **Rubric impact:** Visibility, Professional Appearance, UI Elements, Learnability.
- **Proposal:** Darken supporting text tokens to meet applicable text contrast, modestly increase very small labels, preserve blue branding and non-color status labels. Verify normal/hover/focus/error/disabled states; do not infer contrast solely from screenshots.
- **Complexity / risk:** Small; low functional risk. Validate computed styles and representative dark-system-preference rendering.

### F13 — Returning to results loses list context

- **Severity / evidence:** Medium, Source. Directory/roster query state lives only in component state. Opening a detail route unmounts the list; returning to a deterministic results route recreates defaults. `StudentDetailPage` says Back to results even though prior filters/page are not retained.
- **Affected:** Coordinator/admin directories, advisor roster and related student detail/history navigation.
- **Rubric impact:** Efficiency, Information Architecture, Reversible Navigation.
- **Proposal:** Retain permitted search/filter/page values in URL parameters or scoped session state, and carry a validated internal return destination through details. Restore list context while maintaining safe role paths; reset pagination when filters change.
- **Complexity / risk:** Medium; moderate state synchronization risk. Test deep links, clear filters, pagination, role switch/logout and malformed return values.

### F14 — Load-more failure recovery replaces previous results

- **Severity / evidence:** Medium, Source. Staff schedule `load(nextPage, append)` appends normally, but Retry invokes `load(page || 1)` without append (`StaffStudentSchedulesPage.jsx:54`). If loading page 3 fails while page is 2, retry replaces accumulated results with only page 2 and does not retry page 3.
- **Affected:** Staff schedule cards for Administrator, Coordinator and Advisor.
- **Rubric impact:** Efficiency, Design for Errors, Feedback, Smooth Application Flow.
- **Proposal:** Retain the failed request's page/append intent, keep already loaded cards, deduplicate IDs and retry the failed page. Guard concurrent load-more and stale completions on unmount.
- **Complexity / risk:** Small–Medium; moderate pagination risk. Focused regression should cover success on pages 1/2, failure on 3, retry 3 and preservation of prior records.

### F15 — Lint failures and weak frontend regression coverage

- **Severity / evidence:** High, Executed. Five errors/one warning; no client test script. Current server tests contain useful frontend utility/source assertions, but no browser/component runner was found.
- **Affected:** Offering create/edit/list, shared search, staff schedules; validation workflow.
- **Rubric impact:** Smooth Application Flow (20), Efficiency, Feedback.
- **Proposal:** Resolve lint issues through stable request lifecycles and event-driven initialization appropriate to surrounding code, preserving slot reset behavior. Do not disable lint rules wholesale. Add focused coverage for the modified async/draft/navigation behavior using existing capabilities; decide on any frontend testing dependency only if actually needed and approved.
- **Complexity / risk:** Medium; moderate offering-state regression risk. Re-run lint/build and relevant slot utility/backend tests after each meaningful change.

### F16 — Seed test expectation disagrees with current role behavior

- **Severity / evidence:** Medium, Executed + Source. `seed.test.js:27` asserts `workflowStatus === 'Not Started'` for every user. `User.js:67` defaults this only for Advising Students, returning undefined for other roles. Targeted test failed with actual undefined. This points to a stale fixture assertion; it is not evidence that normal-user workflows should acquire an advising status.
- **Affected:** Baseline seed regression test; not a requested UI/backend logic change.
- **Rubric impact:** Smooth Application Flow; confidence in existing checks.
- **Proposal:** Review expected role-specific seed behavior and update the assertion if stale, with focused tests for each role. Do not change the schema/default or populate the application database to make the test pass. Treat the current failure as a separate baseline item until reviewed.
- **Complexity / risk:** Small; risk of weakening the test if adjusted without checking intended semantics. Backend logic/schema changes remain outside scope.

### F17 — Regression verification is incomplete

- **Severity / evidence:** High, Executed environment limitation. Build/read APIs and 191 targeted tests pass, but browser and MongoDB-backed suite are unavailable. OTP email delivery, mutation persistence, transactional assignment, destructive recovery, notification writes and browser exports were not exercised against the live application.
- **Affected:** All roles, particularly account status, course imports/deletion, offering/template edits and advisor/group assignments.
- **Rubric impact:** Smooth Application Flow (20); prevents any honest 100%-preservation claim.
- **Proposal:** Restore browser access and MongoDB test-cache access before final acceptance. Run writes only in existing isolated fixtures or a named disposable test dataset. Keep live application records untouched. Report any remaining blocker explicitly.
- **Complexity / risk:** Environment-dependent. High impact if acceptance is based only on successful compilation or source presence.

### F18 — Option lists stop at the first 100 records

- **Severity / evidence:** Low currently, Medium at scale; Source. Offering forms request `listCourses({limit:100})` and `listTerms({limit:100})` without consuming all pages. Backend enforces a maximum page size of 100. Executed catalogue currently has 85 courses, so no current course omission was demonstrated. Edit form explicitly retains its selected course if absent, which is helpful.
- **Affected:** Offering create/edit options.
- **Rubric impact:** Efficiency, Visibility, Smooth Application Flow at larger catalogue sizes.
- **Proposal:** Consume existing paginated endpoints or use search within those contracts; retain selected values and show option-load status. Do not introduce a new API endpoint for this UI fix.
- **Complexity / risk:** Small–Medium; low contract risk, request/race handling needs care. Verify a >100-record isolated fixture.

### F19 — Route-specific location and role guard polish

- **Severity / evidence:** Medium, Source. Document title is static (`client/index.html`), wildcard routes silently redirect home, and the student swap route is available under both student roles although its API is Normal Student-only. Sidebar active NavLinks are already a positive feature. Main route titles disappear in several early error returns.
- **Affected:** App routes, shell location, schedule/swap access and page headings.
- **Rubric impact:** Visibility, Learnability, Navigation, Information Architecture.
- **Proposal:** Maintain page-specific document titles, keep headings in system states, offer a useful role-home link for unknown paths, and mirror the existing backend Normal Student restriction around the swap route. Do not alter backend authorization.
- **Complexity / risk:** Small–Medium; moderate direct-route/redirect risk. Verify all existing redirects and permitted role routes.

### F20 — Bundle warning is a secondary performance opportunity

- **Severity / evidence:** Low, Executed. Build emits a 583.98 kB main JS chunk warning. No network performance measurements or slow-load reproduction were performed.
- **Affected:** Initial application load.
- **Rubric impact:** Feedback/Efficiency indirectly; lower priority than functional UX issues.
- **Proposal:** Consider route-level lazy loading only after primary fixes, with accessible Suspense states and unchanged guards/redirects. No new library is necessary.
- **Complexity / risk:** Medium; loading/route regression risk. Do not prioritize this solely to remove a warning.

## 6. Accessibility and responsive acceptance criteria

These checks support the rubric; they are not additional marks or a compliance certification. Relevant standards reference: [W3C WCAG 2.2 Quick Reference](https://www.w3.org/WAI/WCAG22/quickref/).

- Text contrast, reflow and keyboard/focus behavior: assess 1.4.3, 1.4.10, 2.1.1, 2.4.3 and 2.4.7. Normal small text generally needs 4.5:1. Complex tables may need two-dimensional scrolling; ensure surrounding page content reflows.
- Labels/instructions, names/roles and status messages: assess 1.3.1, 3.3.1–3.3.3, 4.1.2 and 4.1.3. Connect visible errors to fields and announce relevant asynchronous results.
- Bypass repeated navigation, route titles and focus not obscured: assess 2.4.1, 2.4.2 and 2.4.11. Check keyboard focus after route and modal transitions.
- Pointer alternatives and target size: assess 2.5.7 and 2.5.8; provide a usable alternative to drag interactions and inspect small inline/text controls. Do not assume a blanket 44px minimum or treat every small table link as an automatic failure without considering exceptions.
- Positive foundations: semantic main/nav, labelled native forms, table captions on many lists, native showModal with Escape/focus return, accessible timetable activation, OTP autocomplete/input modes, active links and several status/alert messages already exist.
- Test mobile 360/390px, tablet 768px and desktop 1280/1440px, plus 200% zoom and reflow at an effective 320px width. Verify all five role menus, catalogue/account filters, directory actions, long names/emails, offering panels, dialogs, timetable scroll and preferences ranking.

No WCAG conformance or responsive-layout pass is claimed before these browser checks are executed.

## 7. Proposed implementation order for approval

1. **Establish regression protection:** preserve this baseline, review the seed assertion, restore test/browser access where possible, and define fixtures and expected behavior for affected workflows. No backend logic/schema work.
2. **Fix high-risk recovery and data loss:** preference refresh/draft preservation, immediate submission locks, visible option loading/retry, schedule empty/error recovery, and safe discard handling.
3. **Prioritize information architecture:** directory scanning and action visibility, grouped detail actions, correct dashboard task links/copy, list-context preservation and predictable reversal links.
4. **Apply consistent accessible responsive styling:** existing control classes/tokens, readable contrast, wrapping/stacking layouts, native timetable dialog, search labels, keyboard alternatives and page titles. Preserve all currently available information/features.
5. **Verify each change and then the whole application:** focused regressions, lint, production build, all available isolated backend tests, browser role/route/form matrix and viewport/keyboard checks. Address the optional bundle warning only if justified after these pass.

Most work is Small–Medium and can be separated into reviewable groups. F05/F06/F07/F13 require extra care because they affect draft state, request races and routing context. No broad rewrite, new website, aesthetic rebrand or live-data migration is proposed.

**Expected grading outcome if the above fixes and complete verification succeed: approximately 88–94/100.** This is a planning estimate, not a revised achieved score or a guarantee. An incomplete browser/persistence verification would keep the application-flow estimate below full marks.

## 8. Regression matrix for implementation acceptance

| Workflow | Baseline already exercised | Required after approved changes |
|---|---|---|
| Five-role authentication | Live login/session/profile reads; isolated invalid-token/session tests | Browser login, refresh persistence, logout, session failure/retry, wrong/inactive credentials and unauthorized URLs. OTP request/resend/expiry/reset in isolated fixtures with captured mail. |
| Administrator terms/catalogue | Live list reads; validator/unit tests | Create/edit validation, ended-term prevention, prerequisites, CSV preview/import, stale updates and guarded deletion in isolated database; keyboard cancel/draft recovery. |
| Accounts | Live account reads, unauthorized 401/403 | Activation/deactivation and session revocation, self-deactivation denial, stale reload and preserved records in isolated fixtures. |
| Offerings | Live list reads; many slot/component/eligibility tests | Wizard steps/back/cancel, option-load failures, field corrections, editable/drag-alternative slots, capacity/reference guards, stale save, publish and partial bulk failure in isolated fixtures. |
| Directories / advisor workflows | Live directory/roster/detail reads | Every filter/search mode/pagination; retained return context; advisor add/remove/assign/reassign permissions/persistence and mail-outcome messages in isolated fixtures. |
| Templates / group assignment | Live templates/options reads; slot-selection utility tests | Draft/publish, complete component rules, reservations, capacity/conflicts, timestamps and atomic assignment/reassignment in isolated replica-set fixtures; cancellation preserves drafts. |
| Student schedules / registration | Processed advising schedule read; empty normal schedule reads; PDF/HTML responses | Processed/draft/reopened/missing-term states, staff pagination retry, assigned-course detail dialogs, browser PDF download and print; keyboard timetable details and mobile scrolling. |
| Preferences | Live GET; advising validation tests | Save/update, server-validation failures, dirty refresh/offline/concurrent update, deadline changing/passing while editing, safe exit and duplicate submission. |
| Academic history / transcripts | Own/staff reads and PDF signature checks | History/transcript return paths, year changes, errors/empty results, cross-student ownership, accurate PDF/download and screen-reader labels. |
| Wallet / swaps / notifications | Read endpoints; normal-role denials | Wallet empty/issues; swap preview/empty/deadline/error/reversal; notification open/close, pagination/read-all and failure feedback in isolated fixtures. No new payment or swap execution feature. |

Approval requested for this controlled frontend improvement plan and focused regression-test corrections/additions. Per the user's Phase 7 instruction, implementation stops here until approval.
