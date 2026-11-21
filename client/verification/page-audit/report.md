# Page spacing inspection — 21 November 2026

## Scope and evidence before implementation

Inspected the running app in an isolated browser at 1280 × 720 with documented development accounts for Administrator, Coordinator, Advisor, Advising Student and Normal Student. Screenshots and observations.json in this directory record the views. Reviewed App.jsx for the complete route inventory. Shared route components are listed together below; redirects do not introduce separate visual surfaces. No decisions, payments, imports, saves or data changes were submitted.

References used for each proposed fix:

- **T**: [Carbon data tables](https://v10.carbondesignsystem.com/components/data-table/usage/) — compact readable rows, integrated toolbars and content-sized tables.
- **F**: [Carbon forms](https://v10.carbondesignsystem.com/components/form/usage/) — related controls grouped together; task-sized forms.
- **M**: [Carbon modal](https://v10.carbondesignsystem.com/components/modal/usage/) and [shadcn Dialog](https://ui.shadcn.com/docs/components/base/dialog) — centered task windows sized for their content.
- **S**: [Atlassian spacing](https://atlassian.design/foundations/spacing/) and [grid](https://atlassian.design/foundations/grid/) — 8/12/16/24 px rhythm and responsive columns.

## Page-specific decisions made before editing

| Page / route family | Observed spacing issue / decision | Reference |
| --- | --- | --- |
| Admin academic-terms | Tall rows, wide header/action padding; tighten padding without reducing type | T, S |
| Admin course-catalogue | Reasonable table density; no page-specific change | T, S |
| Admin course-offerings | Three toolbar bands consume table space; reduce band padding and gaps | T, S |
| Admin course-offerings/new | Large workspace surrounds a small first-step form; content-size introductory steps | F, M, S |
| Admin course-offerings/edit/:id | Source shares the larger scheduling workspace; retain workspace size for the timetable | F, M |
| Admin users | Tall rows and large count band; compact padding | T, S |
| Admin/coordinator/advisor student directories | Advisor Records column wraps into vertical letters, increasing row height; reserve usable width and compact menu summary | T, S |
| Admin/coordinator student details; advisor advising-students/:id and legacy students/:id | Schedule metadata and embedded section spacing consume tab height; tighten gaps, retain five tabs | T, F, S |
| All staff student-schedules | Large term band and footer; compact and use natural-width term label | T, S |
| All staff students/:id/schedule; student schedule | Timetable needs readable day rows; retain cells, tighten surrounding metadata | T, S |
| Admin/coordinator schedule-audit | Large repeated section header; compact header/control arrangement | T, S |
| Admin financial-records; coordinator extra-hours-requests/financial-records | Repeated section header and oversized last column; compact header and table cells | T, S |
| Same financial detail routes /:id | Summary and field padding use too much tab height; compact existing regions | F, S |
| Coordinator pending-work | Large gap above filters; compact filter wrapper | T, S |
| Coordinator mandatory-removal-requests | Three rows stretch a white panel over remaining height; content-size short table | T, S |
| Coordinator/advisor slot-changes | Information requires multiline rows; retain content, inherit compact table geometry | T, S |
| Coordinator extra-hours-requests | Queue header consumes a separate large band; compact existing header | T, S |
| Coordinator advisors | Add action sits on separate row; align beside heading | T, S |
| Coordinator student-advisors | Section root misses desktop flex rules; table exceeds viewport and clips pagination; bound table scroll | T, S |
| Coordinator schedule-templates | Actions clip horizontally; wrap existing actions and compact table padding | T, S |
| Coordinator graduation-plans | One record stretches a large panel; compact results header and content-size table | T, S |
| Coordinator exit-exams | Empty state appropriately explains no matches; no added content | F, S |
| Advisor dashboard | Three links displayed as large widely spaced cards; flatten existing links and reduce section margins | F, S |
| Advisor graduation-plans/drafts | Initial selector is intentionally sparse; populated assignment editor already balanced; retain workflow and centered editor | F, M, S |
| Advisor/coordinator students/:studentId/draft | Validation panel and action bands leave timetable little height; compact existing validation region | F, S |
| Advisor exit-exams | Initial selection state is sparse by design; retain selection workflow | F, S |
| Academic history (student, advisor, coordinator, embedded detail tabs) | Short course list stretches panel; reduce section/tab gaps and content-size surface | T, S |
| Transcript (student, advisor, coordinator) | Empty attended-year state is legitimate; compact common empty-state padding only | T, S |
| Student dashboard, both types | Normal overview observed loaded; advising overview initially loading. Shared content padding reviewed in source; no filler content | S |
| Student registered-courses | Summary, term and table header consume several bands; compact their spacing | T, S |
| Student preferences | Concise launch panel; no additional cards or text | F, S |
| Student request-slot-change | Unavailable-schedule message inside a 240px panel; compact resource/error state | F, S |
| Student calendar | Long lines across a wide card; bound text measure, compact padding; OAuth untouched | F, S |
| Student graduation-plan | Short empty state valid; retain content, compact common empty-state padding | T, S |
| Student wallet | Large balance panel before history; turn existing balance area into compact inline summary | T, S |
| Student extra-hours-payment | Existing tab/table layout balanced; retain functionality, inherit compact short table surface | T, S |
| Normal student swap | Large deadline band and full-width destination selector; compact band, bound form width | F, S |
| Profiles, all roles | Already compact; do not add filler to sparse account profiles | F, S |
| Notifications | Valid concise empty state; compact common empty-state padding | T, S |
| Login/reset-password | Login visually checked; recovery source reviewed. No spacing fix warranted; auth untouched | F, S |

## Coverage limits

The inventory covers every route family in App.jsx, including aliases /, /admin, /profile, /account, advisor students and graduation-plans redirects, coordinator advising-students, and fallback routes. Shared screens were inspected through representative roles rather than re-capturing every identical alias. Screenshots with a loading view are not evidence of their later populated state. Source review supplements these observations. Payment/OAuth provider pages, every data-dependent record, mutation confirmation state, import contents and download contents were not exhaustively exercised. The existing graduation assignment editor was opened with real course rows without saving.

## Implementation boundaries

Only client files. Preserve all colors and original stylesheets, routes, Axios calls, payloads, JWT, OAuth/payment callbacks and file handlers. Add no cards or explanatory text. Use a final, narrowly scoped geometry stylesheet and presentational wrapper classes only.

## Results and verification

- Implemented the referenced spacing corrections in page-density.css. Small JSX changes only move an existing advisor action into its heading, remove a repeated financial heading, identify the wallet wrapper and choose the introductory offering dialog size. Existing event handlers and requests are unchanged.
- Assignment panel reduced from 1619px to 489px at the test viewport; pagination now stays visible and only table rows scroll.
- Academic-history course panel reduced from 337px to 123px for a one-course record; the row text remains readable.
- Graduation results and mandatory removals end after their actual records rather than stretching a blank white panel.
- Advisor Records menu now fits horizontally, reducing accidental row height. Overview links use compact existing rows rather than large separated cards.
- Wallet balance is an inline summary. Offering introductory steps use a centered content-height dialog; scheduling still opens the large workspace.
- Both student dashboards were eventually inspected loaded (see normal-dashboard.jpg and advising-dashboard-final.jpg). Earlier loading screenshots are retained as observations, not successful loaded-state evidence.
- Desktop confirmation screenshots include after-assignments.jpg, after-advisor-roster.jpg, after-advisor-overview.jpg, after-wallet.jpg, after-history-confirmed.jpg and after-offering-dialog-sized.jpg. Mobile overview and academic history checked at 390 × 844; no document horizontal overflow. Original viewport restored.
- All 43 regression checks passed, including exact router/auth-gate preservation, unchanged API modules and original stylesheet/color checks. Changed JSX files passed ESLint. Production build passed with the existing large-bundle warning. Static design detector returned no findings for the scanned changed UI files (design-detection.json).

Intentional empty space remains on sparse accounts and valid empty states. No invented data, additional cards or explanatory filler were added. This is route-family coverage with representative live data, not an exhaustive test of every record or payment/OAuth/mutation state.
