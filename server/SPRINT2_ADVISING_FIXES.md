# Advising fixes: 42, 59, 83, 84, 86 and 87

Historical implementation notes below predate the current Stripe integration. Paymob and the local card simulator described in the dated follow-up were removed; current payment setup and behavior are documented in [Stripe test checkout](PAYMENT_SANDBOX_SETUP.md).

The subsequent [Sprint 2 review fixes](SPRINT2_REVIEW_FIXES.md) address stale academic limits/acceptance, repeat eligibility, replication chronology and the payment/history display gaps. That follow-up passes 679 isolated tests plus build/lint/browser checks; the earlier counts below describe their original snapshots.

## Final workflow follow-up (2026-11-10)

Lifecycle validation/review controls are mounted, and reopened student details remain hidden until review-ready. Extra-hours activation refuses processed schedules and probationary students, reserves available compatible seats atomically and leaves unavailable components for draft editing. Base allowance stays canonical, with approved paid/deferred coverage counted separately; removal/reset/reversal releases only owned seats. Draft slot choices and replacements enforce the student's major. Swap withdrawal after the deadline persists expiration and rejects withdrawal.

Student decision history includes owned pending/rejected requests, response notes and payment attempts. A new student-owned financial-reversal request flow supplies the previously missing 120 trigger, staff approval/rejection, dashboard grouping/blocking and student notices. Direct staff reversal closes a matching pending request. This submitter is an implementation choice because the workbook leaves it unspecified. See [notification documentation](NOTIFICATION_WORKFLOWS.md).

At the time of this follow-up, hosted Paymob test checkout supplemented a local development simulator. Both were later removed in favor of Stripe-hosted test Checkout with signed webhook confirmation; see [current payment setup](PAYMENT_SANDBOX_SETUP.md). Google consent and SMTP verification also remain credential-dependent, and probation warnings still need authoritative semester-tagged academic data.

Cross-course timetable conflict detection now reads semester directly from Mongoose eligibility subdocuments rather than spreading their internal fields. Regression fixtures supply required slot majors, activate advisors when testing active-staff access, and match role-specific workflow defaults. Tests for reservation release assert one reservation during activation and one release, preserving other students' seats.

The dated browser verification used disposable users and a temporary replica set: rejected-decision visibility, student refund submission, coordinator bell delivery/read state, approval, student refund notice/read state and restored wallet balance. It also checked the then-current Paymob entry form. Current card outcomes are processed through Stripe Checkout and its webhook. No shared account records, real calendars, emails or provider transactions were changed in that historical check.

Final verification: **660 tests passed, zero failed** across every isolated `tests/*.test.js` file with `node --test --test-concurrency=4`. Only `admin.integration.test.js` and `seed.integration.test.js` were excluded because they use a configured database. The client production build and ESLint on all changed frontend components passed. Vite retains its existing bundle-size advisory. Provider callbacks/intention creation and email/calendar adapters use isolated fixtures; these results do not prove external credentials or delivery.

## Original fixes and verification

- 42: student request history renders the existing pending-only withdrawal control, with confirmation and the transactional advisor notification.
- 59: overview and staff detail cards reuse the draft builder's academic rules. GPA >= 3.70 or Probation standing reduces the standard allowance by 25%, rounded up. Bachelor eligibility checks the early curriculum and all English courses, including the one/two failed-course exception. Workflow status comes from actual schedules and requests.
- 83: submission checks account, GPA/standing, eligible published offerings, prerequisites, completed/duplicate courses, server-derived repeat pricing and projected hours. Concurrent requests serialize on the student record; cancelled/refunded requests do not reserve hours.
- 84: selected details show current checks, hour totals/maximum, graduation basis and quote validation. Decisions retain assessment snapshots; older completed requests without snapshots are labelled without inventing historical checks.
- 86: Advisor, decision, settlement option and every settlement status can be combined, with server validation and advisor scoping.
- 87: a response note is required. Approval revalidates eligibility and quoted course hours/rates/subtotals/total. Changed quotes require a new request. Ineligible requests can still be rejected. Decision, snapshot and notification share a transaction; approval does not activate courses.

The one-year exception uses remaining applicable catalogue courses, known curriculum coverage, recorded completions, published offerings, prerequisite order and term budgets. It searches the request term and up to two subsequent configured terms ending within one year. The current-term limit is 34; future limits use standard plus activated approved hours, capped at 34. An eligible approved exit exam can replace its single remaining failed course. Missing evidence leaves the standard-plus-three limit in force. This does not submit or approve a graduation plan.

No migration or credentials are required. Transactions require a MongoDB replica set/Atlas. Existing request/list response shapes remain; selected details now return the scoped request rather than searching students by request ID.

Run from `server`:

```powershell
node --test tests/sprint2AdvisingFixes.test.js tests/availableNotificationIntegrations.test.js tests/advisingRules.test.js tests/advising.integration.test.js tests/slotChangeAdjudication.test.js tests/studentDetail.test.js
```

29 new regression checks cover academic boundaries, eligibility exceptions, one-year feasibility, pricing, concurrency, ownership, filters, stale approval data and rollback. Browser checks used disposable accounts and an isolated replica set: withdrawal/advisor delivery, consistent overview/detail cards, blocked probation submission, valid submission, Advisor/Wallet/Failed filters, eligibility details, valid approval, blocked probation approval and permitted rejection. Build and changed-file lint passed. The known six baseline server failures remain outside this change.
