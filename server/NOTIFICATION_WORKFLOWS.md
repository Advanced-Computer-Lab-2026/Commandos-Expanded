# Requirements 118, 120 and 121

## Implemented behavior

The existing notification bell and recipient-scoped API display coordinator-action notifications and deadline reminders. Financial-reversal submission/review controls extend the student payment and staff Financial records pages. Background jobs start only when `server.js` is launched as the application entry point, after database connection and index initialization. They run at startup and every 60 seconds. Importing the Express app for tests does not start them. MongoDB Atlas or a replica set is required for request transactions.

### 118: probation warning email

Academic data must supply these User fields together:

- `academicStanding: 'Probation'`
- `consecutiveProbationCount: 2` or greater
- `probationAssessmentTerm`: the AcademicTerm ID of the semester whose completed assessment produced that count.

Only active Advising Students with a completed assessment term (`termEndDate <= now`) qualify. The job does not calculate the counter from grades, change academic standing, or substitute the current term when the assessment reference is absent. Existing untagged students are skipped. No historical semester is inferred or backfilled. Academic-data owners must maintain the count and assessment reference, and reset the count when a student leaves probation. This branch adds no academic-results import or standing-edit UI.

The warning goes to the student's `@student.guc.edu.eg` address and explains that remaining on probation in the following semester may expose them to termination. It is sent once per student and assessment term, including catch-up for completed assessments after downtime. A later assessment with a qualifying count can produce another warning; an unchanged assessment cannot.

Real SMTP is required: `SMTP_HOST`, `SMTP_PORT` (default 587), `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM`. Port 465 uses TLS; other supported ports require STARTTLS. Port 25 is rejected. Missing configuration or rejected delivery leaves the job pending; there is no console-email fallback and no success flag for merely logging an email.

`ProbationEmailDelivery` stores the assessment, delivery state, attempt count, retry time and a five-minute claim lease. Retries back off from five minutes to at most one hour. Expired claims can be recovered after a worker restart. Current eligibility is checked again before sending. Errors stored in the database are generic and do not contain credentials or email content.

SMTP cannot guarantee exactly-once delivery: if a process dies after the mail server accepts an email but before MongoDB records success, retrying can send a duplicate. Persisted claims prevent normal concurrent workers from sending the same job, and acknowledged jobs are not sent again.

### 120: coordinator action notifications

All active Coordinators are notified when:

- A graduation plan is submitted or resubmitted; link: `/coordinator/graduation-plans`.
- An exit-exam request is created; link: `/coordinator/exit-exams`.
- A mandatory-course removal request is created; link: `/coordinator/mandatory-removal-requests`.
- An Advisor submits an extra-hours request (83); link: `/coordinator/extra-hours-requests`.
- A student requests reversal of an owned, eligible payment receipt or deferred charge; link: `/coordinator/extra-hours-requests/financial-records`.

The request transition and its notifications share a transaction. If notification persistence fails, the transition rolls back. Invalid submissions, private draft saves and repeated/stale submissions do not produce notifications. New graduation-plan submissions after rejection have a distinct revision key.

**Financial-reversal ownership decision:** the workbook does not specify the submitter. The bugfix adopts the owning Advising Student as submitter, with Coordinator/Administrator review. This is an implementation choice, not quoted workbook wording. `POST /api/financial/me/documents/:recordId/reversal-request` requires an eligible owned record and reason. `GET /api/financial/reversal-requests` is scoped to the student or all requests for staff. Staff approve/reject via `POST /api/financial/reversal-requests/:id/decision` with a response note. Duplicate pending requests and repeated decisions are rejected. Approval revalidates 102 eligibility, reverses the charge and notifies the student in one transaction. A direct staff reversal also closes a matching pending request. Rejection preserves the charge and sends a decision notice. Pending reversals appear in Pending work and block processing. New collections/indexes initialize automatically; no historical backfill occurs.

The implemented workflows call the shared helper *inside the transaction that creates or transitions the request into a state requiring coordinator action*, including financial reversal:

```js
import { notifyCoordinators } from './coordinatorNotificationService.js';

await notifyCoordinators({
  type: 'extraHours', // or 'financialReversal'
  requestId: request._id,
  studentId: request.student,
  revision: 'submitted', // change for a genuine resubmission of the same request
  actionLink: '/coordinator/ACTUAL_IMPLEMENTED_REVIEW_ROUTE',
  session,
});
```

The helper accepts only a local coordinator review route. The future workflow owns authorization, eligibility checks and the meaning of “requires action.” Do not call it from GET/list handlers or before a request becomes actionable. Reusing a request/revision key does not create duplicate notifications for a recipient. There is no notification backfill for existing requests or for coordinators activated after an event.

### 121: reminders for assigned schedules that remain open

Qualifying records are current-term Advising schedules with status `Draft`, `Reopened` or `Ready for Student Review`, owned by active Advising Students assigned to active Advisors in the advising roster. Students without schedules, unassigned students and processed schedules are excluded.

An Advisor receives one reminder per qualifying schedule per deadline window. Each active Coordinator receives one summary per term/window. The first window is within seven days and more than one day before the deadline; the second is within the final day. No reminder is sent at or after the deadline. A startup within the final day sends only the final-day reminder, not both windows. Reminders include the deadline formatted in `Africa/Cairo` and link to the student or coordinator directory.

Recipient/event unique keys persist across restarts and prevent repeated polling from creating duplicates. Changing the deadline establishes a new reminder cycle. Newly assigned advisors can receive their own reminders within the applicable window. Coordinators' existing summary messages remain snapshots of the qualifying schedule count when created.

## Verification

```powershell
cd server
node --test tests/notificationJobs.test.js tests/graduationPlanSubmission.test.js tests/advisorManagement.test.js tests/notifications.test.js
```

These suites use temporary MongoDB replica sets and mock outgoing email. They do not connect to the configured development database or send real warnings. Coverage includes eligibility, exact deadline boundaries, missing schedules, inactive recipients, concurrency, retries, expired leases, SMTP acceptance, notification ownership and rollback of all three request types.

Manual checks: submit a valid request through each implemented workflow, sign in as an active Coordinator, open the bell, follow the notification link, and mark it read. For jobs, use an isolated database with a tagged completed probation assessment, working test SMTP, and a current term with an assigned open schedule inside a reminder window. Restart the server and confirm notices are not duplicated. Do not alter shared academic data or live deadlines merely to exercise the jobs.

Verification on this branch: 73 focused tests passed and the client production build passed. The complete server suite reported 471 passing and three failing tests. All three failures were reproduced on a clean export of the starting commit: academic-history access expected 200 but received 401; seed validation expected `Not Started` but received no workflow status; account-role permissions expected 403 but received 401. These baseline failures were left outside this feature's scope.

Browser verification used the built client, real application routes/services and a temporary MongoDB replica set. Through the UI, an Advisor submitted mandatory-removal and exit-exam requests; a Coordinator followed both notifications to the correct review pages. After approving the isolated exit-exam request, the Advisor submitted a graduation plan, and its coordinator notification opened the submitted plan list. Notification clicks and Mark all read persisted read status. Advisor and Coordinator deadline reminders appeared once for the single assigned open schedule; the student without a schedule produced no reminder. The production probation-email function used a captured transport: the correct student address and warning text were verified in a test mailbox, with exactly one email after 31 worker scans. Real SMTP delivery remains unverified. Shared accounts, schedules and deadlines were not changed, and the temporary QA server/database were stopped afterward.
