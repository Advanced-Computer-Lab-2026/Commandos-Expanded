# Sprint 3 frontend design changes

Completed 12 October 2026, following approval of the audit with the additional restriction to frontend design only.

## Scope preserved

All 27 modified application files are under `client/src`. No files under `server`, API wrappers, validation utilities, deadline hooks, authentication/session context, shared request/submission hooks, route definitions, dependency manifests or lockfiles were changed. No dependency was added. No application database records were created, edited or deleted.

The offering create/edit components contain validation and API handlers alongside their markup. A comparison against HEAD confirmed that their complete state/fetch/validation/submit definitions before the page return remain identical. Their changes are limited to page layout classes and the create page's Cancel navigation control. Existing role conditions, fields, validation attributes, payloads, filters, publication rules and permissions remain in place.

The original [audit](SPRINT3_UI_UX_AUDIT.md) remains the pre-change baseline. This report records the narrower design pass; it does not claim that every original functional recommendation was implemented.

## Changes and requirements addressed

| Change | Outcome | Rubric criteria |
|---|---|---|
| Student directory | Existing 13 fields grouped into six columns: student identity, academic details, advisor, workflow, account/activity and actions. All values and original destinations retained. Narrow-screen CSS presents rows as cards, retaining table header markup for assistive technology. | Information Architecture, Efficiency, Visibility, UI Elements |
| Search and result hierarchy | Associated labels on shared search controls; accessible names for assignment/standing/semester controls; result count and filter heading in the directory; clear page h1 for advisor assignments. | Learnability, Visibility, Information Architecture |
| Shared styles | Darker supporting text/table headings; consistent primary/secondary actions; wrapped toolbars/action rows/pagination; improved small labels and metadata; defined missing color tokens. Declared common text ratios now 5.54–5.91:1. | Professional Appearance, Visibility, UI Elements, Satisfaction |
| Responsive presentation | Offering builder stacks below 1100px; swap panels stack below 900px; directory rows adapt below 900px; mobile role menus and controls wrap; profile fields use one column on small screens. Duplicate offering/history/schedule page padding removed. | Information Architecture, Professional Appearance, Satisfaction |
| App navigation | Deterministic history/profile return controls; Cancel and return control on create-offering; Back to my schedule on swap preview; schedule title and return link remain available during loading/errors. | Navigation Is Reversible, Visibility, Design for Errors |
| Dialog accessibility | Timetable meeting details reuse existing native Modal for focus containment, Escape and focus restoration. Backdrop dismissal retained specifically for timetable details. Import dialog reflects its existing busy state and announces displayed errors. | UI Elements, Feedback, Navigation, Design for Errors |
| Dashboard task discovery | Links to existing registered courses, schedules, advising roster and advising-student tools. Accurate View profile wording; advisor missing-department fallback no longer invents a department. | Information Architecture, Learnability, Efficiency |
| Keyboard presentation | Skip-to-main links and focusable targets in both shells; existing focus styling retained; reduced-motion preference respected. | Visibility, UI Elements, professional accessibility |
| Error/empty presentation | Schedule failures retain context and app return links; swap failures can retry using the existing revision-triggered loader; loading states have status semantics. No response codes, authorization or validation rules changed. | Feedback, Design for Errors, Navigation |

## Files modified

All paths below are relative to `client/src`:

| Group | Files |
|---|---|
| Shared layout/styles | `components/admin/AdminLayout.jsx`, `components/coordinator/CoordinatorLayout.jsx`, `components/admin/admin.css`, `components/advising/advising.css` |
| Search/directory/assignment presentation | `components/common/StudentSearchBar.jsx`, `components/common/StudentFilters.jsx`, `components/coordinator/StudentDirectoryTable.jsx`, `components/coordinator/AdvisorAssignments.jsx`, `pages/coordinator/StudentDirectoryPage.jsx` |
| Offering/import presentation | `components/admin/CreateOfferingModal.jsx`, `components/admin/EditOfferingModal.jsx`, `components/admin/OfferingTable.jsx`, `components/admin/ImportCoursesModal.jsx` |
| Dialog/timetable/schedules | `components/admin/Modal.jsx`, `components/schedule/TimetableGrid.jsx`, `components/schedule/TimetableGrid.css`, `pages/schedule/studentSchedules.jsx`, `pages/schedule/SwapSchedulesPage.jsx`, `pages/schedule/StaffStudentSchedulesPage.jsx` |
| Academic/profile/detail presentation | `pages/academic/AcademicHistoryPage.jsx`, `pages/academic/TranscriptPage.jsx`, `pages/profile/ProfilePage.jsx`, `components/profile/UserProfileCard.jsx`, `pages/coordinator/StudentDetailPage.jsx`, `pages/advisor/AdvisingStudentDetailPage.jsx` |
| Dashboards | `pages/student/StudentDashboard.jsx`, `pages/advisor/AdvisorDashboard.jsx` |

This results report is an added documentation file, alongside the previously added audit. No backend-related files were edited, including tests.

## Verification performed

| Check | Result and limits |
|---|---|
| Production build | `npm.cmd run build --prefix client` passed. The existing >500 kB bundle warning remains; no code-splitting or loading architecture changes were introduced. |
| Client lint | Four errors and one warning remain, down from five errors and one warning. The unused React import in shared search was removed. Remaining findings are pre-existing request/effect-state logic in offering create/edit/list and staff schedule loading; they were not suppressed or rewritten during this design pass. |
| Existing selected regression tests | **190 passed, 0 failed**, using auth, semester/season, offering validation/components/slots/majors/tracks, template slot and advising-rule tests. These include existing tests of frontend validation utilities, which were not edited. |
| Existing seed tests, run separately | **1 passed, 1 failed**, unchanged baseline failure at `server/tests/seed.test.js:27`: undefined versus expected Not Started. The role-specific schema default and backend test were deliberately not changed. |
| React server-render checks | **14 passed**: associated search labels, all grouped directory data, action destinations, conditional history link, loading announcement, native dialog/busy markup, timetable content/activation markup, profile fields/mail link, skip targets/role navigation for all five roles, and schedule heading/return path while loading. These check generated HTML, not CSS layout or actual browser interactions. |
| Live read-only HTTP checks | **20 passed**, including JSON parsing: login, restored session, own profile and one relevant feature read for each of the five roles, through the client `/api` proxy. Documented fictional fixtures used; credentials/tokens were not saved to repository files. No mutation workflows tested against live records. |
| Scope checks | Git diff showed no changes to backend, API, utility/validation, auth/context, hook, router or dependency files. Offering state/fetch/validation handlers matched HEAD. `git diff --check` passed. |
| Contrast calculation | Shared table headings: 5.91:1; descriptions: 5.54:1; helper text: 5.90:1, based on declared colors. This does not establish contrast for every computed or inline state. |
| Browser checks | Unavailable: browser/app inventory still empty. No new screenshot, viewport, keyboard, native-dialog interaction, download/print or screen-reader verification is claimed. |
| Complete database integration suite | Still unverified because the previously attempted run hit the MongoDB cache sandbox restriction and its elevated rerun was declined. No additional permission request or live database workaround was made. |

Selected regression command, from `server`:

```powershell
node --test tests/auth.test.js tests/semesterSeason.test.js tests/offeringValidation.test.js tests/courseOfferingValidation.test.js tests/offeringComponents.test.js tests/offeringSlotEditor.test.js tests/offeringSlotValidation.test.js tests/slotMajor.test.js tests/offeringTracks.test.js tests/templateSlots.test.js tests/advisingRules.test.js
```

Temporary verification artifacts: `%TEMP%/commandos-sprint3-design-tests.log` and `%TEMP%/commandos-design-render-checks.mjs`. The latter uses the existing Vite/React packages without adding a frontend test dependency.

## Outstanding limits and design-only exclusions

- Rendered layout and interaction checks remain necessary. Responsive CSS and native dialog wiring were implemented and compiled, but cannot honestly be labelled browser-verified.
- The original preference refresh/draft-loss risk, unsaved-change guards, immediate mutation locks, option-load/request races, list-state restoration, staff load-more recovery and >100 option pagination were not changed. These involve state/request behavior beyond this design-only pass.
- Existing backend seed assertion failure and four lint logic errors remain. The original static document title and role routing remain unchanged to avoid expanding the routing/functional scope.
- No complete WCAG conformance or 100% regression-preservation claim is made. Successful build, rendered HTML checks and selected API/test results are evidence for the checked subset.

## Revised grading estimate

**Provisional estimate: 82/100, with a plausible range of 76–86 pending browser verification.** This is an estimate for the design pass, not an awarded score. The product manager's assessment is subjective. The initial 88–94 target assumed functional recovery/draft fixes and complete verification; the new design-only restriction leaves those items outstanding.

| Requirement | Maximum | Revised estimate |
|---|---:|---:|
| Information Architecture | 20 | 18 |
| Feedback and Responsiveness | 5 | 4 |
| Navigation Is Reversible | 5 | 4 |
| Learnability | 5 | 4 |
| Visibility | 5 | 4 |
| Efficiency | 5 | 4 |
| Design for Errors | 10 | 6 |
| Satisfaction | 5 | 4 |
| UI Elements | 10 | 9 |
| Professional Appearance | 10 | 9 |
| Smooth Application Flow | 20 | 16 |
| **TOTAL** | **100** | **82** |

## Remaining manual checks

1. Inspect all five role workspaces at 360/390px, 768px and 1280/1440px; check directory row/card content, filter controls, profile fields, offering builder and contained timetable scrolling.
2. Use Tab/Shift+Tab to follow skip links and all search/actions; open a timetable meeting with Enter/Space; check dialog focus containment, Escape, backdrop dismissal and focus restoration.
3. Open history/profile/schedule directly and check deterministic return links and loading/error paths. Test existing wizard step Back and new Cancel control.
4. Confirm all directory fields remain visible, all filters work and original profile/history/transcript/detail destinations remain correct.
5. Verify long names/emails, empty records, current role restrictions, actual computed colors, 200% zoom and reduced-motion settings.
6. Run mutation/persistence and download/print checks in the existing isolated test environment when available, using the audit's regression matrix. Keep live academic records unchanged.
