# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Five authenticated GUC (German University in Cairo) roles operating across role-scoped workspaces (no public sign-up; all accounts exist in MongoDB and use institutional email domains):

1. **Normal Student (`@student.guc.edu.eg`)** — Views assigned/processed standard-group weekly timetable, registered courses, credit hours, and days off; downloads/prints schedules; connects OAuth calendars (Google/Outlook) for recurring teaching-period sync; browses eligible same-subject destination groups and submits, tracks, withdraws, or atomically completes whole-schedule swaps before deadlines.
2. **Advising Student (`@student.guc.edu.eg`)** — Views assigned advisor, academic history (completed, current, remaining courses), and year-filtered transcripts with PDF export; submits priority-ranked scheduling preferences; views completed drafts (`Ready for Student Review`) and final `Processed` schedules; requests, tracks, and withdraws pre-processing slot changes; views accepted graduation plans and exit-exam decisions; manages wallet balance and settles approved extra-hours requests via wallet, sandbox payment gateway, or next-installment deferral with receipts/confirmations; receives probation-warning emails and workflow notifications.
3. **Advisor (`@guc.edu.eg`)** — Searches, filters, and opens advising students across the roster (including own assigned students); reviews academic history, transcripts, advising reasons, credit allowances, bachelor-project eligibility, and student preferences; creates open drafts, sets bachelor-project season (Winter/Spring), adds mandatory and eligible courses, assigns/changes/removes lecture/tutorial/lab slots atomically, checks validation issues, marks completed drafts `Ready for Student Review`, processes or reopens schedules (with required reason); requests mandatory-course removals and extra credit hours; adjudicates assigned students' slot-change requests; drafts, saves privately, submits graduation plans, and requests exit exams.
4. **Coordinator (`@guc.edu.eg`)** — Oversees the full student directory and system-derived pending-work dashboard; manages advisor roster additions/removals and student-advisor assignments; manages standard schedule templates and normal-student study groups; executes advising schedule building, validation, review-ready/processing/reopening, and slot-change adjudication; approves/rejects mandatory-course removals, extra-hours requests, submitted graduation plans, and exit-exam requests; inspects, filters, and exports schedule audit history and extra-hours financial records, including wallet refunds and deferred-charge cancellations.
5. **Administrator (`@guc.edu.eg`)** — Activates/deactivates user accounts (preserving history and revoking sessions); creates/updates academic terms and registration/advising/swap deadlines; manages course catalogue CRUD and validated CSV bulk imports; creates, updates, deletes, duplicates across terms, and publishes/unpublishes term course offerings and lecture/tutorial/lab slots; has read-only access to student details/schedules and full access to audit history and extra-hours financial record inspection, reversal, and export.

## Product Purpose

Centralize academic advising, course offering administration, student scheduling, whole-schedule swaps, graduation planning, extra-hours billing/settlement, and academic transcript tracking for the German University in Cairo (MET Faculty — CS and DMET curricula) into a single rule-enforced web platform. The system replaces disconnected spreadsheets and paper advising flows, ensuring every student receives a clash-free, curriculum-valid schedule while preserving institutional rules and staff auditability.

## Positioning

Rule-computed, transaction-safe university scheduling rather than manual status bookkeeping:

- **Derived Workflow States:** Student workflow statuses (`Schedule Assigned`, `Swap Request Open`, `Swap Completed`, `Swap Withdrawn`, `Swap Expired` for Normal Students; `Not Started`, `Draft`, `Ready for Student Review`, `Change Request Pending`, `Pending Approval`, `Awaiting Payment Choice`, `Deferred to Next Installment`, `Ready to Process`, `Processed`, `Reopened` for Advising Students) are calculated automatically from completed actions and cannot be manually overwritten.
- **Atomic Seat & Swap Integrity:** Slot assignments, slot changes, slot-change approvals, and two-student whole-schedule swaps execute transactionally against published capacities and timetable clash checks so a final seat or swap cannot be double-claimed.
- **Immutable Auditability:** Schedule processing/reopening actions (with mandatory reopening reasons) and extra-hours financial/settlement records are automatically logged with actor identity, version, and timestamps.

## Operating Context

- **Academic Terms & Deadlines:** Operations revolve around Winter, Spring, and Summer `AcademicTerm` records defining term dates, teaching dates, advising deadlines, and normal-student whole-schedule-swap deadlines; affected writes are blocked after deadlines.
- **GUC Curriculum & Credit Rules:** Two hours equal one lecture, tutorial, or lab session (`MET and DMET Curriculum`). Standard credit allowances depend on semester (34 hrs for semesters 3–4, 30 for 5–6, 28 for 7, 24 from 8 onward); on the GUC GPA scale, `GPA >= 3.70` or `Probation` standing reduces the allowance by 25% (rounded up) and blocks extra-hour increases. Non-graduating students may request up to +3 extra hours (within 34 max); students graduating within one year may request up to 34 total hours (EGP 1,000/hr repeated, EGP 800/hr new).
- **Bachelor Project Rules:** Eligible students (semesters 1–6 and all English courses including RPW complete, with at most 1–2 outstanding failed semester 1–6 courses) take the Winter/Spring project plus at most 4 courses (up to 2 core + 2 humanities) governed by extra-hours approval and settlement.
- **UX & Evaluation Rubric (`Non-functional Requirements`):** Pages are evaluated on clean information architecture (well-divided layouts, minimal wasted whitespace, no stray buttons, structured menus), immediate feedback/responsiveness, **reversible in-app navigation without relying on the browser Back button**, visibility/learnability/efficiency, explicit error handling, visual symmetry/consistency across components, and non-regression of all 128 functional requirements.

## Capabilities and Constraints

- **Full Functional Scope:** Covers Requirements 1–128 across authentication/OTP reset/profiles/notifications, student/advisor management, academic terms, course catalogue & CSV import, term offerings & slot duplication/publication, standard templates & group swaps, weekly timetable grids & print/OAuth calendar sync, academic history & year-filtered transcript PDFs, priority preferences, draft course/slot management with validation/review-ready/process/reopen lifecycle, mandatory removal & extra-hours approvals, wallet/sandbox gateway/installment deferral & financial reversals, graduation plans & exit exams, pending-work dashboard, and audit/financial exports.
- **Access & Privacy Boundaries:** No public sign-up. Normal Students cannot view Advising-Student history/transcript workflows. Whole-schedule swaps hide requester identities from eligible peers. Incomplete advising drafts remain invisible to students until `Ready for Student Review`. Private graduation plan drafts remain invisible to students, coordinators, and other advisors until submitted. Sandbox payments and calendar OAuth must never store card numbers, CVVs, or third-party passwords.
- **Technical & Environment Constraints:** Requires MongoDB Atlas / replica set for multi-document transactions. Backend validation and role middleware are authoritative. Incomplete features or unconfigured external credentials (SMTP mail, OAuth secrets) must fail safely without fabricating delivery/payment success.

## Brand Commitments

- **Product Identity:** `Commandos · University Scheduling` (GUC MET — CS & DMET academic scheduling & advising platform).
- **Binding Visual Constraints (User-Specified):**
  - Color palette (**Vintage Library**): `#0B1E36`, `#2B3A55`, `#6C5A49`, `#B8936A`, `#EFE3D3`.
  - Font pairing: `Fraunces` (Headings / Display) and `DM Sans` (Body / UI), applied on an `8px` spacing scale.

## Evidence on Hand

- Full specification, grading rubric, curriculum tables, and evaluation database requirements: [`requirements_output.txt`](requirements_output.txt) (128 Functional Requirements, Non-functional UX/UI rubric, MET & DMET Curriculum, and Evaluation DB requirements: 10 MET CS/DMET advising students, CS/DMET courses, 10 electives, 5 advisors, 1 coordinator, 1 administrator).
- Application architecture and implementation status documentation: [`README.md`](README.md) and [`client/src/App.jsx`](client/src/App.jsx).
- **Absences not to fabricate:** No external user testimonials, live production deployment URLs, customer counts, or SLA benchmarks exist; payment gateway and third-party calendar/email integrations operate via sandbox/local configuration unless real `.env` credentials are supplied.

## Product Principles

1. **System-Enforced Academic Integrity:** Never rely on manual status overrides or UI-only checks; compute eligibility, allowances, workflow statuses, clashes, and seat capacities authoritatively on the server.
2. **Reversible Navigation & Clear Wayfinding:** Every detail view, drawer, wizard, and sub-workspace must offer explicit in-app navigation back to its parent workflow without forcing users to use browser Back.
3. **Calm Operational Density:** Tables, timetables, directories, and checklists must divide information cleanly with consistent spacing and component symmetry so complex academic data scans effortlessly without wasted space or decorative noise.
4. **Design for Errors & Real Academic Variance:** Surface missing prerequisites, credit limits, slot clashes, full capacities, and pending approvals clearly with actionable recovery paths, and support realistic data lengths and empty/loading states.
5. **Auditability & Preserved History:** Account deactivation, advisor reassignment, schedule reopening, and financial reversals preserve prior records, versions, and audit trails intact.

## Accessibility & Inclusion

- Clear semantic landmarks, keyboard-accessible menus/dialogs/timetable slots with visible focus indicators, legible contrast across warm/dark surfaces, and responsive layouts across desktop and laptop screens without horizontal page breakage on dense weekly timetables.
