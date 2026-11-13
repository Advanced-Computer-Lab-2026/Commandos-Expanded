# Technical UI audit — client/src/

Date: 13 November 2026. Audit only; application source unchanged.
The user selected all five critique priorities for follow-up. This audit retains those priorities and adds technical findings.

Revalidated on the repeated audit request: build, lint and full-tree detector were rerun; the ten earlier findings remain present in the inspected source. One additional active filter-feedback defect is documented below. Total: 11 findings (P0: 0, P1: 5, P2: 6, P3: 0). Browser measurements below are retained from the earlier pass; no new authenticated or mobile browser coverage is claimed.

## Scope and verification

Full-tree detector scan across client/src/; source searches across page/component/style files, with focused manual validation of active routes, shared controls, forms, schedules, financial views and dialogs. Inventory from the critique: 260 source files, 48 JSX page files, 126 JSX component files. This is not exhaustive execution of every page.

Browser: fresh login view reached at localhost:5173/login. Desktop DOM measurements: viewport/document width both 1280px, primary sign-in button 44px high, inputs approximately 40.8px high. No authenticated role session was used; protected-page issues below are source-verified, not browser-reproduced. Mobile and zoom layouts remain runtime-unverified.

Checks:
- npm run build --prefix client: PASS. JS 904.57 kB, gzip 244.19 kB; CSS 147.34 kB, gzip 27.95 kB. Build warns about a chunk over 500 kB.
- npm run lint --prefix client: FAIL, 20 errors. 10 are inside client/src/; 10 are maintenance scripts outside this requested tree. In-scope issues are unused imports/variables; they are not proof of runtime UI failure.
- Impeccable detector: 8 warning objects despite launcher exit 0. One overused-font; seven side-tab. They are aesthetic signals, not automatic technical defects.

## Implementation integrity verdict

FAIL: the implementation does not yet meet every PRODUCT.md requirement, despite a coherent shared visual system. Verified gaps affect dirty-form safety, competing actions, dialog accessibility and exact financial labels. The detector does not establish these domain defects.

## Health score

| Dimension | Score /4 | Key finding |
|---|---:|---|
| Accessibility | 2 | Legacy modal semantics, unlabeled course checkboxes and error contrast. |
| Performance | 2 | All role screens are eagerly included in a 904.57 kB JS chunk. |
| Responsive design | 2 | Responsive table wrappers exist, but active advisor modal has fixed 550px width. |
| Theming | 2 | Semantic root palette exists; specialized inline colors/styles remain. Light-only is intentional, not a missing dark-mode defect. |
| Implementation integrity | 2 | Several verified PRODUCT.md action-safety and label gaps. |
| Total | 10/20 | Acceptable; significant work needed. Not a WCAG conformance assessment. |

## Detailed findings

### 1. [P1] Schedule state is not keyed/reset when the student changes
Location: client/src/pages/schedule/studentSchedules.jsx:17–29.
Category: Implementation integrity / loading / error recovery.
Evidence: changing studentId starts a request but does not clear schedule/error or set a keyed loading state. Success only calls setSchedule; an earlier error remains and wins the rendering branch.
Impact: a reused route can display the previous student's schedule while the new student's URL loads, or remain in an error state after a successful response.
Recommendation: key resource state to studentId, clear stale errors, show loading for each new identity, and provide explicit Retry.
Suggested command: $impeccable harden. Standard: PRODUCT.md record integrity and loading/feedback rules. This does not establish unauthorized API disclosure.

### 2. [P1] Active extra-hours modal lacks shared dialog semantics and mobile bounds
Location: client/src/pages/advisor/RequestExtraHoursModal.jsx:63, :76, :107, :131. Active caller: pages/advisor/AdvisingStudentDetailPage.jsx:173.
Category: Accessibility / responsive / consistency.
Evidence: div overlay with no dialog role/name, focus containment/restoration or Escape handler; course checkboxes sit beside spans without associated labels; width fixed at 550px. Cancel remains enabled while request submission is loading.
Impact: keyboard/screen-reader users lack a predictable modal interaction; narrow screens can exceed the fixed panel width; dismissing during submission hides pending feedback.
Recommendation: reuse the shared native Modal, associate course labels, bound width/max-height to the viewport, scroll the body and apply consistent busy-close policy. Preserve all inputs/callbacks.
Suggested commands: $impeccable adapt, $impeccable harden. Standards: dialog semantics/keyboard behavior and PRODUCT.md responsive/control consistency requirements. Protected runtime not reproduced.

### 3. [P1] Extra-hours error text has insufficient contrast
Location: client/src/pages/advisor/RequestExtraHoursModal.jsx:179–184.
Category: Accessibility / theming.
Evidence: #ff4d4f text on rgba(255,77,79,0.1), composited over the white modal background, calculates to approximately 2.90:1. No other .error-msg override was found in client/src.
Impact: the message explaining a failed request can be difficult to read.
Recommendation: use the semantic danger foreground/background combination and verify resulting contrast. This is a calculation from source colors, not a browser color sample.
Suggested command: $impeccable harden.
Standard: WCAG 2.2 SC 1.4.3, normal-text minimum 4.5:1. https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html

### 4. [P1] Preferences can lose edits without Cancel/discard handling
Location: client/src/pages/student/SchedulingPreferencesPage.jsx:26, :73, :88, :94.
Category: Implementation integrity / navigation.
Evidence: local editable values have no dirty guard or Cancel. Timer/focus refresh can remount the keyed form if remote updatedAt changes.
Impact: in-app navigation or a competing remote update can discard work without a choice.
Recommendation: add explicit Cancel and shared dirty-state protection; retain dirty data through background refresh.
Suggested command: $impeccable harden. Standard: PRODUCT.md reversible navigation and regression safety.

### 5. [P1] Swap mutations do not share a lock or final confirmation
Location: client/src/pages/schedule/SwapSchedulesPage.jsx:50–60, :80, :85, :112, :118, :135.
Category: Implementation integrity / disabled state.
Evidence: handlers set busyId but have no synchronous shared in-flight guard; buttons disable only their own request ID or submit marker. Completing a request directly mutates the schedule and may withdraw an existing request.
Impact: competing operations remain activatable, and a consequential change occurs without a review/Cancel step. Server invalid-transaction acceptance was not tested.
Recommendation: shared immediate in-flight guard, disable every conflicting mutation, and summarize destination/withdrawal consequences in confirmation.
Suggested command: $impeccable harden. Standard: PRODUCT.md invalid-action prevention and confirmation feedback.

### 6. [P2] Page refresh can unmount an in-flight slot-change form
Location: client/src/pages/student/RequestSlotChangePage.jsx:27–28, :38, :50; components/student/SlotChangeRequestForm.jsx:15–36.
Category: Implementation integrity / loading.
Evidence: page Refresh checks only result.loading. Submission busy/ref state lives inside the child. Refresh removes data and unmounts the child while its POST can still complete.
Impact: progress/success state disappears; a remounted form loses the local duplicate-request guard. This is not proof of duplicate server acceptance.
Recommendation: lift pending/dirty state to the parent, disable refresh/navigation appropriately and retain mutation results.
Suggested command: $impeccable harden. Standard: PRODUCT.md loading, feedback and error prevention.

### 7. [P2] Contradictory preferences lack local validation
Location: client/src/pages/student/SchedulingPreferencesPage.jsx:33–40, :52–62.
Category: Implementation integrity / feedback.
Evidence: independent preferred/avoided/day-off groups; time ranges submit without local start/end-order checks.
Impact: conflicting instructions produce avoidable submission/review errors.
Recommendation: validate conflicts inline, explain blockers and preserve server authority.
Suggested command: $impeccable harden. Standard: PRODUCT.md invalid-action prevention.

### 8. [P2] Initial swap failures remove the page's retry control
Location: client/src/pages/schedule/SwapSchedulesPage.jsx:65–69.
Category: Accessibility / error recovery.
Evidence: initial error returns text before rendering PageHeader/Refresh. Initial loading text has no live-status role.
Impact: after an initial load failure, users cannot explicitly retry in the page; recovery depends on focus/timer refresh, leaving for another page or browser reload.
Recommendation: use PortalState with Try again, preserve the page header/navigation and announce loading.
Suggested command: $impeccable harden. Standard: PRODUCT.md clear feedback and in-app recovery; status-message accessibility review.

### 9. [P2] Document labels do not use the required exact vocabulary
Location: client/src/pages/student/ExtraHoursSettlementPage.jsx:198, :203, :317; pages/staff/FinancialRecordsPage.jsx:191.
Category: Implementation integrity / terminology.
Evidence: Paid receipt, Payment receipt, several deferred variations, and raw recordType.
Impact: users see different names for the same document across roles/history/details.
Recommendation: shared presentation mapping to Paid Receipt and Deferred-Payment Confirmation; keep API enums unchanged.
Suggested command: $impeccable clarify. Standard: PRODUCT.md exact financial labels.
No reviewed deferred item was incorrectly labeled as paid.

### 10. [P2] Every role loads the complete route bundle
Location: client/src/App.jsx:1–53 and production build output.
Category: Performance.
Evidence: static page imports, one JS chunk of 904.57 kB (244.19 kB gzip). No route lazy boundaries in App.jsx.
Impact: login/student use downloads code for unrelated staff workflows; increased transfer/parse work. No field performance timing measured.
Recommendation: lazy-load route groups and specialized workflows with accessible loading boundaries; verify routes and interaction preservation.
Suggested command: $impeccable optimize.

## Table overflow, theming and noise triage

### 11. [P2] Slot-change filter loading failures are silently discarded
Location: client/src/pages/staff/SlotChangeAdjudicationPage.jsx:28–35; components/staff/SlotChangeFilterPanel.jsx:9–29.
Category: Implementation integrity / loading / error recovery.
Evidence: filter options start as empty arrays, and getSlotChangeFilterOptions failures are swallowed by an empty catch. Filter controls have no loading/failed state or error message; the main request list can still succeed independently.
Impact: Advisors and Coordinators see enabled Status/Course/Advisor filters with missing choices and cannot distinguish a network failure from an empty catalogue. The main list's success can conceal the filter failure.
Recommendation: track option loading/error separately, disable affected controls, explain the failure and provide an explicit Retry filter options action while leaving the list usable.
Suggested command: $impeccable harden. Standard: PRODUCT.md loading, disabled-state and clear-feedback rules.

### Full-tree table inventory recheck

A source inventory found literal tables in 39 JSX files; 38 have recognizable scroll-wrapper patterns. The exception, components/academic/CourseHistoryAccordion.jsx, has a clipping container and no scroll wrapper but no current import was found. Keep it as a dormant overflow risk rather than claim an active Academic History outage. The active AcademicHistoryPage renders its own scroll-wrapped tables. Wrapper presence is a static safeguard, not a rendered guarantee at all viewport/zoom settings.

- TimetableGrid has overflow-x:auto and mobile day-agenda alternatives. Advisor/coordinator graduation-plan tables use table-scroll. Roster/financial/pending-work views have specific stacked-row breakpoints. Large min-width alone is not a confirmed page overflow bug.
- Do not remove table scroll or clip fields as an overflow fix. Remaining tables need authenticated narrow/zoom browser validation before declaring all pages overflow-free.
- Portal main padding and compact table rules already reduce whitespace; no global whitespace defect was verified.
- Compact 32–38px controls fall below the audit's preferred 44px touch target but are not automatically WCAG 2.2 AA violations. AA SC2.5.8 uses 24px with spacing/exceptions; evaluate actual spacing. https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
- Light-only color-scheme is explicit. Missing dark mode is not a defect against PRODUCT.md.
- Closed sidebar has visibility:hidden via editorial.css:112; no transform-only-hidden-navigation finding is retained.
- Detector warnings concern Inter, timetable/callout borders, rejection feedback and a legacy StudentHomePage that appears unrouted. No ignores added.
- Dormant components/coordinator/SubmittedPlansTable.jsx:19 destructures the object-returning useResource as an array, and uses malformed/nested table primitives later. No active import found; record as dormant-source risk, not an active Coordinator outage and not included in the ten active findings.
- Lint errors are recorded separately from the eleven findings.

## Positive findings

Shared five-role breadcrumbs provide explicit in-app navigation. Native shared dialogs, keyboard-aware menus/selects, semantic PortalState alerts/statuses, abortable fetches, system-derived badges, eligibility blockers and export/print affordances are strong foundations. Swap browse renderer does not show requester names/emails. API payload privacy, full credit/probation enforcement and hidden-draft behavior were not certified by this frontend audit.

## Recommended work order

1. $impeccable harden — identity-keyed schedule state, shared busy locks, safe dirty navigation, validation and recoverable errors.
2. $impeccable adapt — shared extra-hours modal, viewport bounds and keyboard/label semantics.
3. $impeccable clarify — financial presentation mapping and exact domain language.
4. $impeccable optimize — route-level splitting and bounded swap option loading.
5. $impeccable polish — cross-role table/button/menu consistency after behavior fixes.

All five critique priorities remain in scope. Changes require regression verification of routes, inputs, PDF/CSV/print flows and all five roles. No UI fixes performed by audit.

