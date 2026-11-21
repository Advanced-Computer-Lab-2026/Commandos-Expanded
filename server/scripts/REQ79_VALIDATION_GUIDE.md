# Requirement 79: end-user validation tests

These are dedicated development fixtures, not real university records. All new
students and synthetic courses use faculty `QA79` so that they do not add
graduation requirements to existing MET students. Existing users, passwords,
academic histories, schedules, offerings, and capacity counts are not edited.

Use an existing Advisor or Coordinator account. The assigned advisor is
`s2qa.advisor1@guc.edu.eg`. The new student accounts use
`r79qa.01@student.guc.edu.eg` through `r79qa.11@student.guc.edu.eg`, with password
`Req79-QA-2026!`. Students cannot run staff validation actions themselves.

## Open each case through the website

1. Sign in as Advisor or Coordinator.
2. Open **Advising students** (Advisor) or **Students** (Coordinator).
3. Search by the student ID below, or search the name prefix **R79 QA**. Clear
   restrictive filters if necessary; all fixtures belong to the assigned advisor.
4. Select the student, then click **Open Draft Schedule**.
5. Click **Validate draft** and record the messages before making corrections.
6. On an invalid case, click **Mark Ready for Student Review** and confirm the
   transition is refused. The student must remain in Draft.
7. Apply the correction below, then click **Refresh validation** / **Validate
   draft** again. The corresponding issue should disappear.

All cases start as Draft in the current term. They require an open advising
deadline for mutations. Merely opening a schedule or refreshing validation does
not process it. Do not process or mark the valid comparison cases ready until
you have captured the initial results.

| Student ID | Name suffix | Initial result | Correction through the website |
|---|---|---|---|
| 96-79001 | Missing Mandatory | Missing mandatory `QA79-MANDATORY` | Use **Select Mandatory Courses**, register that course, then expand it in the schedule and assign its lecture, tutorial and lab. |
| 96-79002 | Missing Required Slots | Missing lecture, tutorial and lab for `QA79-BASE` | Expand the registered course, assign one component at a time, and revalidate after each assignment. Only the remaining missing components should still be reported. |
| 96-79003 | Unmet Prerequisite | `QA79-ADVANCED` requires `QA79-PREREQ` | Remove the optional `QA79-ADVANCED` course through the draft's course list. The baseline course remains, so the schedule is not empty. Do not falsify a passing grade to clear this issue. |
| 96-79004 | Unpublished Offering | No published offering for `QA79-UNPUBLISHED`; its saved assignments are unavailable | In a separate Administrator session, open **Course offerings**, find `QA79-UNPUBLISHED` in the current term, and publish it. Return to the staff schedule and refresh validation. This affects only the new QA offering. |
| 96-79005 | Timetable Clash | `QA79-CLASHA` and `QA79-CLASHB` lectures overlap on Wednesday 08:15-09:45 | Expand `QA79-CLASHB` and assign its alternative **Friday 08:15-09:45** lecture. The editor replaces that course's current lecture and leaves the other course unchanged. |
| 96-79006 | Capacity Reservation | `QA79-CAPACITY` has an assigned slot without a reserved seat | **Unassign** its lecture, then **Assign** the same available lecture again. Validation between those actions should change from a capacity issue to a missing lecture; after reassignment, both issues should be gone. |
| 96-79007 | Credit Limit Exceeded | 30 registered credits; 28 allowed without activated approval | Remove one optional `QA79-HOURS*` course. Its slots should be released and the total should become 24, within the limit. |
| 96-79008 | Full Reserved Slot Valid | No issues: a full slot is already reserved for this student | Do not change it initially. Validate and confirm zero remaining seats does not invalidate an existing reservation. |
| 96-79009 | Approved Extra Hours Valid | No issues: 30 credits are covered by the 28-hour allowance plus 2 activated, course-specific extra hours | Validate without changes. Compare this result with cases 07, 10 and 11. |
| 96-79010 | Pending Extra Hours | 30 credits exceed the usable 28-hour allowance; a Pending request does not increase it | Inspect the pending request as Coordinator if desired. For an immediate validation-only correction, remove one optional course and revalidate. Approval alone must not count as activated extra hours. |
| 96-79011 | Wrong Course Approval | 30 credits fail course-specific coverage: the approval covers unregistered `QA79-SPARE` | Inspect the approval: it must not cover the registered `QA79-HOURS*` courses. Remove one optional registered course to restore validity. A displayed aggregate allowance does not override course-specific coverage. |

Cases 09 and 11 contain explicitly labelled synthetic approval/settlement
snapshots to exercise validation. They do not represent real payments or usable
payment-flow test requests. No wallet was debited, and these fixtures are not
evidence that a payment was processed.

### Additional capacity prevention check

On case 06, use **Select Eligible Courses** to add `QA79-FULL`, then expand that
course. Its only lecture is reserved by case 08 and has zero remaining seats.
**Assign** must be disabled; this student must not be able to take the last
student's seat. Remove this optional course afterward, then follow case 06's
unassign/reassign correction to clear its original reservation issue. Keep case
08 unchanged until this check is complete.

## What each test proves

- Missing mandatory registrations are checked independently from slot assignment.
- Every required lecture, tutorial and lab is checked separately.
- Prerequisites must already be satisfied; merely selecting a prerequisite in
  the same draft must not count as passing it.
- An unpublished course cannot become review-ready merely because its old slots
  remain saved in the schedule.
- Existing overlapping assignments are detected, even though the normal slot
  picker prevents creating new overlaps.
- A saved assignment without a reservation is rejected; an already reserved,
  full slot is valid.
- Pending, unrelated or unactivated approvals cannot bypass the standard or
  course-specific credit-hour rules.

## Rechecking without resetting progress

`node scripts/prepareReq79Validation.mjs --verify` reads the current results and
prints them without modifying records. After end-user corrections, results are
expected to differ from the initial fixture errors.

The preparation script defaults to preview. `--apply` inserts only the dedicated
fixtures into database `test`, in one transaction, and refuses to overwrite an
existing fixture or reuse a conflicting identity. The inserted identifiers are
recorded in `REQ79_VALIDATION_MANIFEST.json`. Do not rerun `--apply` to reset
progress. No existing course offering should be unpublished or altered for these
tests.
