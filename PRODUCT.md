# Commandos Expanded

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The product serves the German University in Cairo (GUC) across five roles: Normal Student, Advising Student, Advisor, Coordinator, and Administrator. Product context covers the whole app.

- Normal Students use standard scheduling and schedule-swap workflows.
- Advising Students work with advisors on academic scheduling and related requests.
- Advisors can view and filter the full advising-student directory (including filtering for their assigned students), review academic records, and prepare advising schedules, slot-change responses, extra-hour requests, and graduation plans for their assigned students.
- Coordinators manage student/advisor assignments and coordinate scheduling, requests, and review work.
- Administrators manage academic terms, the course catalogue, offerings, accounts, and authorized academic operations.

## Product Purpose

Bring student scheduling, academic advising, advisor coordination, and academic administration into one shared system. Success means users can complete their permitted scheduling and advising work while preserving academic records, role permissions, and distinct Normal Student and Advising Student workflows.

## Operating Context

This is a GUC university scheduling project developed for CSEN 704 / DMET 706, Advanced Computer Lab. Sprint 1 and Sprint 2 requirements and grading rules constrain future changes.

The existing implementation uses a React/Vite client, React Router, an Express API, and MongoDB/Mongoose. The client lives in `client/`, the server in `server/`. Run the client with `npm run client` from the repository root; Vite is configured for port 5173 and proxies `/api` to port 5000. `npm run dev` starts both parts.

## Capabilities and Constraints

The codebase includes role-specific workspaces for academic terms, catalogue and offerings, student directories, advisor management, scheduling, academic history and transcripts, graduation plans, requests, financial records, notifications, and calendar connections. Existing routes are evidence of implementation scope, not proof that every requirement or external integration is complete. Verify behavior against the relevant client and server implementation before claiming support.

The following user-confirmed rules apply to all future UI work:

1. **Reversible in-app navigation:** Every page must include explicit in-app Back, Cancel, or breadcrumb navigation. Never rely on the browser's back button.
2. **Strict layout symmetry and hierarchy:** Keep menus, buttons, and data tables consistent and symmetric across all five roles. Avoid excessive whitespace and ungrouped floating buttons.
3. **System-derived statuses and error prevention:** Workflow statuses are read-only and system-computed. Clearly disable or block invalid actions, including processing schedules with pending requests or exceeding credit/probation limits, and provide clear feedback messages. Preserve server-side enforcement as well as UI feedback.
4. **Privacy and financial label accuracy:** Keep Normal Student swap requesters anonymous in browse views. Strictly distinguish "Deferred-Payment Confirmation" from "Paid Receipt."
5. **Regression safety:** Preserve all existing Sprint 1 and Sprint 2 routes, form inputs, and interactive flows without breaking functionality
6. **Visibility, responsiveness, and domain formats:** Surface live credit-hour counters (selected, allowed, extra, remaining), remaining slot capacities, blocking steps, and calendar days off clearly. Provide loading states and confirmation feedback for all actions. Preserve GUC formats (XX-XXXX student IDs, @guc.edu.eg / @student.guc.edu.eg emails, no public sign-up, inverted GPA probation $\ge 3.70$), keep incomplete drafts hidden from students, and retain all PDF/CSV export, print, and CSV row-error displays..

Preserve existing university terminology, academic-record integrity, role permissions, and the separation between Normal Student and Advising Student workflows. Visual consistency must retain the actions and information appropriate to each role.

## Brand Commitments

Preserve the existing Commandos Expanded name, GUC context, university terminology, and the user-confirmed layout and hierarchy rules above. Initialization does not establish a replacement visual identity.

## Evidence on Hand

- `README.md`: product purpose, setup, role descriptions, implementation notes, limitations, and references. Its older status sections and later feature additions need comparison with current code before use as capability claims.
- `client/src/App.jsx`: current routes and role guards.
- `client/src/pages/` and `client/src/components/`: existing screens, form inputs, navigation, and interactive behavior to preserve.
- `server/`: API handlers, services, models, tests, and workflow documentation for academic and financial rules.
- `assets/`: existing project assets; inspect individual files before treating them as approved brand or proof assets.

Do not invent deployment, integration readiness, performance, accessibility compliance, or completion claims. Repository licensing remains a team decision according to the README.

## Product Principles

- Make every workflow navigable and reversible within the app.
- Use a consistent hierarchy across roles while preserving their distinct responsibilities and permissions.
- Prevent invalid actions and explain the system's decisions clearly.
- Protect academic records, requester privacy, and the exact meaning of financial states.
- Improve the interface without regressing existing routes, inputs, or workflows.

## Open Decisions

No additional product-specific accessibility standard or deployment target was confirmed during initialization. Future work must establish any requirements it needs without claiming unverified compliance or deployment readiness.
