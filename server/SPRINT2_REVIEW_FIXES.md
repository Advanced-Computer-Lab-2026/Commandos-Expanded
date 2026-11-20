# Sprint 2 review fixes

Branch: `codex/bugfixes-sprint2-review`, based on main `4ad09a4`. This change addresses the eight code-review findings. Google OAuth and SMTP are treated as working per the user's instruction. Live Paymob third-party verification is deferred; the common academic settlement checks still apply before creating its checkout and again before activation.

This is a historical review snapshot. Its Paymob references describe the earlier implementation; the current branch uses Stripe-hosted test Checkout and signed Stripe webhooks as documented in [payment setup](PAYMENT_SANDBOX_SETUP.md).

| Review finding | Requirements | Fixed behavior |
| --- | --- | --- |
| F1: bachelor companions | 60, 91–92 | Submission/approval and settlement validate the resulting project/companion selection. An approval issued before project registration cannot activate three core companions or exceed the other project limits. Rejected settlement creates no charge/receipt and leaves wallet/schedule unchanged. |
| F2: stale hour allowance | 83, 91–92; validation 79/81 | A shared current-term assessment supplies the non-graduating standard-plus-three ceiling or evidence-based 34-hour ceiling. Settlement and final validation recompute it after draft edits. Course selection displays and enforces that same cap. Graduation-based evidence is locked for transactional activation/processing. |
| F3: earlier-semester repeats | 83/87 | Published lower-semester offerings can serve later-semester students, consistent with draft progression. Major, prerequisites, completion, pricing and publication checks remain. Future-semester courses remain unavailable. |
| F4: stale graduation acceptance | 113/114 | Coordinator acceptance revalidates remaining courses, offering availability, prerequisite order, exit exams, credit limits and the submitted course/hour snapshot inside the decision transaction. Relevant existing academic records are locked against concurrent edits. An invalid plan remains Submitted, with no decision/notification; rejection remains possible so the Advisor can correct it. |
| F5: replication chronology | 24 | Preview/execution require the source academic year/season to precede the target. Source choices require a later available target, target choices exclude earlier/equal periods, and changing the source clears a stale target selection. |
| F6: student rate display | 88 | The payment page displays each course's price per hour alongside hours, subtotal and total, consistent with the existing dashboard summary. Missing legacy rates are labelled rather than invented. |
| F7: staff request history | 95 | Authorized request details include recorded creation/decision, payment attempts, receipts, deferrals and reversals. Advisors open View history; Coordinators see the same timeline in request details. History contains only safe public fields and retains request ownership checks. Receipt issuance and later reversal have distinct entries. The Coordinator history stays inside the modal's scrollable body. |
| F8: reversed simulator status | 97 | Payment history shows the actual Completed/Refunded/Cancelled/etc. status, with Sandbox as a separate mode label. It no longer labels every simulator receipt Paid. |

No historical backfill or manual status overwrites are introduced. History uses existing recorded timestamps, decisions, attempts and financial documents. It does not fabricate missing Coordinator decisions or provider callback details. MongoDB transactions require Atlas or a replica set.

## Verification

**679 tests passed, zero failed**, across all isolated server test files using `node --test --test-concurrency=4`. Only `admin.integration.test.js` and `seed.integration.test.js` were excluded because they use a configured database. The new `sprint2ReviewFixes.test.js` adds 19 regressions for stale approvals, project limits, current versus graduating budgets, retake progression, final validation, stale/cached graduation data, concurrent offering changes, rollback, term chronology and scoped history.

The client production build and ESLint on all changed frontend components passed. Vite retains the existing bundle-size advisory.

Focused verification from `server`:

```powershell
node --test --test-concurrency=4 tests/sprint2ReviewFixes.test.js tests/sprint2AdvisingFixes.test.js tests/availableNotificationIntegrations.test.js tests/graduationPlanSubmission.test.js tests/gradPlanGovernance.test.js tests/termReplication.test.js
```

This is also `npm run test:sprint2-review-fixes`; the new regression file is included in the default server test command.

Browser checks used the production client build, real application routes/services, disposable accounts and a temporary replica set:

- Student payment page showed EGP 800/hour and a refunded simulator receipt labelled Refunded · Sandbox.
- Advisor View history showed the earlier declined attempt, successful retry and reversal.
- Coordinator Details showed the same timeline with wrapped details, working body scrolling and a visible Done button that closes the modal.
- Administrator duplication offered only the later Spring target for the selected Winter source; earlier/equal periods were absent.

No real payments, emails, calendar writes or shared academic records were changed. Temporary browser fixtures/server code were removed after use.

The existing requirement-118 data contract is unchanged: authoritative completed-semester probation count and assessment-term fields must be supplied by academic data. SMTP transport being available does not itself generate that academic assessment.

This branch is committed for review. Merging into main requires the user's subsequent approval.
