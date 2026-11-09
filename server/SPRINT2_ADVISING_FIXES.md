# Advising fixes: 42, 59, 83, 84, 86 and 87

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
