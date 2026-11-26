# Sprint 2 evaluation database scenarios

Prepared 2026-11-09T20:27:26.863Z in Atlas database test. Current term: Winter 2026.

All NEW s2qa accounts use password: Sprint2-QA-2026!

Existing accounts, passwords, grades, history, advisor assignments, and catalogue were preserved.
Synthetic receipts and audit entries are labelled S2 QA. They do not represent real money or proof that missing lifecycle code executed.

## Mandatory-course evaluation fixtures

Run `node server/scripts/prepareSprint2Evaluation.mjs` against a fresh, isolated Winter test database with the course catalogue and an open advising deadline. Pass `--apply` after the dry run. Rebuild the isolated database to repeat decisions with fresh requests.

| Scenario | Use |
|---|---|
| `rpwrepeat` | As `s2qa.removaladvisor@guc.edu.eg`, register the failed `RPW 401` or submit a first-makeup removal request. |
| `removalapprove` | As coordinator, approve the pending removal with a note and verify that the course, hours, and slot reservations are removed. |
| `removalreject` | As coordinator, reject the separate pending removal with a note and verify that the course, hours, and slot reservations stay in the draft. |
| `rosterstudent` | Use `s2qa.rosteradvisor@guc.edu.eg` for advisor-roster removal tests. This student will become unassigned. |

## Current Stripe payment evaluation accounts

The following four accounts were seeded in the `test` database on 2026-11-20. Each has an advising schedule and one approved request. Laila's successful Stripe test payment has been reconciled and is now Paid, with DE 303 in her schedule. The other three remain available for decline, awaiting-card and wallet cases. Card data stays on Stripe Checkout.

| Case | Name | Email | Password | Approved request |
|---|---|---|---|---|
| Stripe success | Laila Fawzy | laila.fawzy@student.guc.edu.eg | DevOnly-Commandos-2026! | DE 303 · EGP 3,200 · **Paid** |
| Stripe decline | Karim Nabil | karim.nabil@student.guc.edu.eg | DevOnly-Commandos-2026! | MATH 501 · EGP 3,200; use `4000 0000 0000 0002` |
| Awaiting card | Dina Hossam | dina.hossam@student.guc.edu.eg | DevOnly-Commandos-2026! | CSEN 503 · EGP 3,200; leave unpaid |
| Wallet | Tarek Mahfouz | tarek.mahfouz@student.guc.edu.eg | DevOnly-Commandos-2026! | DE 404 · EGP 3,200; wallet starts at EGP 6,000 |

The existing `mohamed.ahmed@student.guc.edu.eg` account also has an approved AS 102 request for EGP 1,600 ready for a Stripe success attempt.

| Staff role | Email |
|---|---|
| Administrator | s2qa.admin@guc.edu.eg |
| Coordinator | s2qa.coordinator@guc.edu.eg |
| Advisor | s2qa.advisor1@guc.edu.eg |
| Advisor | s2qa.advisor2@guc.edu.eg |

| Scenario | Student email | Student ID | Assigned advisor |
|---|---|---|---|
| Start New Draft | s2qa.start@student.guc.edu.eg | 97-80001 | s2qa.advisor1@guc.edu.eg |
| Failed And Unattended | s2qa.mandatory@student.guc.edu.eg | 97-80002 | s2qa.advisor1@guc.edu.eg |
| Mandatory Allowance Limit | s2qa.limit@student.guc.edu.eg | 97-80003 | s2qa.advisor1@guc.edu.eg |
| Editable Course Slots | s2qa.draftslots@student.guc.edu.eg | 97-80004 | s2qa.advisor1@guc.edu.eg |
| Review Ready Slot Requests | s2qa.review@student.guc.edu.eg | 97-80005 | s2qa.advisor1@guc.edu.eg |
| Other Advisor Review Ready | s2qa.review2@student.guc.edu.eg | 97-80006 | s2qa.advisor2@guc.edu.eg |
| Processed Schedule | s2qa.processed@student.guc.edu.eg | 97-80007 | s2qa.advisor1@guc.edu.eg |
| Reopened Schedule | s2qa.reopened@student.guc.edu.eg | 97-80008 | s2qa.advisor1@guc.edu.eg |
| Bachelor Winter Eligible | s2qa.bachelor@student.guc.edu.eg | 97-80009 | s2qa.advisor1@guc.edu.eg |
| Bachelor Season Mismatch | s2qa.bachelorspring@student.guc.edu.eg | 97-80010 | s2qa.advisor1@guc.edu.eg |
| Wallet Payment | s2qa.wallet@student.guc.edu.eg | 97-80011 | s2qa.advisor1@guc.edu.eg |
| Gateway Failure Retry | s2qa.gateway@student.guc.edu.eg | 97-80012 | s2qa.advisor2@guc.edu.eg |
| Installment Deferral | s2qa.defer@student.guc.edu.eg | 97-80013 | s2qa.advisor1@guc.edu.eg |
| Refund And Charge Cancellation | s2qa.finance@student.guc.edu.eg | 97-80014 | s2qa.advisor2@guc.edu.eg |
| Graduation draft | s2qa.plandraft@student.guc.edu.eg | 97-80015 | s2qa.advisor1@guc.edu.eg |
| Graduation submitted | s2qa.plansubmitted@student.guc.edu.eg | 97-80016 | s2qa.advisor2@guc.edu.eg |
| Graduation accepted | s2qa.planaccepted@student.guc.edu.eg | 97-80017 | s2qa.advisor1@guc.edu.eg |
| Exit Exam new | s2qa.exitnew@student.guc.edu.eg | 97-80018 | s2qa.advisor1@guc.edu.eg |
| Exit Exam pending | s2qa.exitpending@student.guc.edu.eg | 97-80019 | s2qa.advisor2@guc.edu.eg |
| Exit Exam approved | s2qa.exitapproved@student.guc.edu.eg | 97-80020 | s2qa.advisor1@guc.edu.eg |
| Exit Exam rejected | s2qa.exitrejected@student.guc.edu.eg | 97-80021 | s2qa.advisor1@guc.edu.eg |
| Normal normal1 | s2qa.normal1@student.guc.edu.eg | 97-80022 | None (normal student) |
| Normal normal2 | s2qa.normal2@student.guc.edu.eg | 97-80023 | None (normal student) |
| Normal normal3 | s2qa.normal3@student.guc.edu.eg | 97-80024 | None (normal student) |
| Normal mismatch | s2qa.mismatch@student.guc.edu.eg | 97-80025 | None (normal student) |

## Testing order

- Req 24: Admin → offerings → duplicate Winter 2026 into the empty S2 QA Winter copy-target term. Copies should remain unpublished.
- Req 35–39: normal1 has an Open request for group 9002. Log in as normal2 to accept it; normal3 can create/withdraw a separate request. mismatch must not see the exact-course match.
- Req 40–48: review has a Pending CSEN 501 request. Advisor One/coordinator can compare group 9002 (one seat) and group 9003 (full). review2 belongs to Advisor Two and can submit/withdraw a new request.
- Req 59–60: bachelor is Winter-eligible, bachelorspring has a Spring intention and must be blocked in Winter. mandatory is not eligible. limit is a probation student with a 23-hour ceiling.
- Req 62–74: start has no draft; mandatory has a draft, failed CSEN 301, unattended CHEMP 102, optional preferences, and removal request statuses. limit has exactly 23 mandatory hours and must not accept other courses. draftslots has selected CSEN 501 without slots; add/remove eligible courses and resume drafts.
- Req 75–78: open draftslots. Choose CSEN 501 components in group 9001; group 9002 has one seat and group 9003 is full. Change/remove slots and verify capacities.
- Req 79–82: these ACTIONS are not implemented. Seeded review/processed/reopened states allow viewing, access-control and request tests, but cannot supply missing validation/process/reopen buttons.
- Req 83–88, 95–96: Coordinator → extra-hours requests has Pending, Approved and Rejected examples across two advisors. Advisor One owns a Pending request for draftslots and can withdraw it. Use other eligible non-scheduled courses for new requests.
- Req 90–94: wallet has an approved repeated DE 303 request and EGP 20,000 balance. gateway has EGP 0 and a failed sandbox attempt to retry. defer has an approved ELCT 201 request for installment choice. Use sandbox test cards shown by the UI; no real payment is taken.
- Req 97–102, 127: finance has a paid wallet receipt and deferred charge, both reversible once. View/search/filter/export as admin/coordinator, then refund/cancel. All S2QA financial references are synthetic.
- Req 103–107, 110–114: plandraft is editable, plansubmitted awaits coordinator decision, planaccepted is visible to its student. Each has exactly CSEN 1001 and HUMA 1001 remaining with published Spring offerings. Reject with a note, correct and resubmit as the owning advisor.
- Req 108–109, 115: exitnew has no request; exitpending awaits a decision; exitapproved and exitrejected show outcomes. Each has only failed CSEN 1003 remaining and no published repeat in the next three terms.
- Req 116: processed can authorize its own Google Calendar. Real Google OAuth configuration and user consent are still required; no OAuth tokens were fabricated or changed.
- Req 117, 119–122: seeded unread notifications and real pending requests populate lists/dashboard. Perform new requests/decisions to test actual notification hooks. The current deadline is in December, so automatic near-deadline reminders are time-dependent.
- Req 118: limit supplies probation data, but real warning delivery requires two completed probation assessments and a real deliverable student email. No warning email was sent or fabricated by this setup.
- Req 123–126: filter/export the labelled S2 QA lifecycle audit examples. New automatic process/reopen events remain dependent on missing Req 81–82.

Known partial implementation defects from the code audit still apply; database population does not repair them.

Backup and inserted-record manifest: C:\Users\Dell\AppData\Local\Temp\commandos-sprint2-2026-11-09T20-27-26-863Z

Dataset tag: commandos-sprint2-qa-20261109-v1. The script refuses to overwrite an existing dataset or reset test progress.

## Verified current Users table

Read-only snapshot 2026-11-09T20:34:53.345Z. Known test passwords were checked against stored bcrypt hashes. Unknown passwords were not reset.

| Name | Role | Email | Verified password | Student ID | Major | Semester |
|---|---|---|---|---|---|---|
| Marian Saad | Administrator | dev.admin@guc.edu.eg | DevOnly-Commandos-2026! |  |  |  |
| S2 QA Administrator | Administrator | s2qa.admin@guc.edu.eg | Sprint2-QA-2026! |  |  |  |
| Ali Hatem | Advising Student | eval.ali.hatem@student.guc.edu.eg | DevOnly-Commandos-2026! | 90-10001 | CS | 3 |
| Basel Nasser | Advising Student | eval.basel.nasser@student.guc.edu.eg | DevOnly-Commandos-2026! | 90-10002 | DMET | 5 |
| Dalia Ibrahim | Advising Student | eval.dalia.ibrahim@student.guc.edu.eg | DevOnly-Commandos-2026! | 90-10003 | CS | 7 |
| Fares Hussein | Advising Student | eval.fares.hussein@student.guc.edu.eg | DevOnly-Commandos-2026! | 90-10004 | DMET | 9 |
| Hana Mahmoud | Advising Student | eval.hana.mahmoud@student.guc.edu.eg | DevOnly-Commandos-2026! | 90-10009 | CS | 9 |
| Laila Samir | Advising Student | eval.laila.samir@student.guc.edu.eg | DevOnly-Commandos-2026! | 90-10007 | CS | 5 |
| Maya Saleh | Advising Student | eval.maya.saleh@student.guc.edu.eg | DevOnly-Commandos-2026! | 90-10005 | CS | 1 |
| Nour Ahmed | Advising Student | eval.nour.ahmed@student.guc.edu.eg | DevOnly-Commandos-2026! | 90-10008 | DMET | 7 |
| Omar Yassin | Advising Student | eval.omar.yassin@student.guc.edu.eg | DevOnly-Commandos-2026! | 90-10006 | DMET | 3 |
| Payment QA Gateway Student | Advising Student | payqa.gateway@student.guc.edu.eg | DevOnly-Commandos-2026! | 98-99102 | CS | 5 |
| Payment QA Wallet Student | Advising Student | payqa.wallet@student.guc.edu.eg | DevOnly-Commandos-2026! | 98-99101 | CS | 5 |
| S2 QA Bachelor Season Mismatch | Advising Student | s2qa.bachelorspring@student.guc.edu.eg | Sprint2-QA-2026! | 97-80010 | CS | 7 |
| S2 QA Bachelor Winter Eligible | Advising Student | s2qa.bachelor@student.guc.edu.eg | Sprint2-QA-2026! | 97-80009 | CS | 7 |
| S2 QA Editable Course Slots | Advising Student | s2qa.draftslots@student.guc.edu.eg | Sprint2-QA-2026! | 97-80004 | CS | 5 |
| S2 QA Exit Exam approved | Advising Student | s2qa.exitapproved@student.guc.edu.eg | Sprint2-QA-2026! | 97-80020 | CS | 10 |
| S2 QA Exit Exam new | Advising Student | s2qa.exitnew@student.guc.edu.eg | Sprint2-QA-2026! | 97-80018 | CS | 10 |
| S2 QA Exit Exam pending | Advising Student | s2qa.exitpending@student.guc.edu.eg | Sprint2-QA-2026! | 97-80019 | CS | 10 |
| S2 QA Exit Exam rejected | Advising Student | s2qa.exitrejected@student.guc.edu.eg | Sprint2-QA-2026! | 97-80021 | CS | 10 |
| S2 QA Failed And Unattended | Advising Student | s2qa.mandatory@student.guc.edu.eg | Sprint2-QA-2026! | 97-80002 | CS | 5 |
| S2 QA Gateway Failure Retry | Advising Student | s2qa.gateway@student.guc.edu.eg | Sprint2-QA-2026! | 97-80012 | CS | 5 |
| S2 QA Graduation accepted | Advising Student | s2qa.planaccepted@student.guc.edu.eg | Sprint2-QA-2026! | 97-80017 | CS | 10 |
| S2 QA Graduation draft | Advising Student | s2qa.plandraft@student.guc.edu.eg | Sprint2-QA-2026! | 97-80015 | CS | 10 |
| S2 QA Graduation submitted | Advising Student | s2qa.plansubmitted@student.guc.edu.eg | Sprint2-QA-2026! | 97-80016 | CS | 10 |
| S2 QA Installment Deferral | Advising Student | s2qa.defer@student.guc.edu.eg | Sprint2-QA-2026! | 97-80013 | CS | 5 |
| S2 QA Mandatory Allowance Limit | Advising Student | s2qa.limit@student.guc.edu.eg | Sprint2-QA-2026! | 97-80003 | CS | 5 |
| S2 QA Other Advisor Review Ready | Advising Student | s2qa.review2@student.guc.edu.eg | Sprint2-QA-2026! | 97-80006 | CS | 5 |
| S2 QA Processed Schedule | Advising Student | s2qa.processed@student.guc.edu.eg | Sprint2-QA-2026! | 97-80007 | CS | 5 |
| S2 QA Refund And Charge Cancellation | Advising Student | s2qa.finance@student.guc.edu.eg | Sprint2-QA-2026! | 97-80014 | CS | 7 |
| S2 QA Reopened Schedule | Advising Student | s2qa.reopened@student.guc.edu.eg | Sprint2-QA-2026! | 97-80008 | CS | 5 |
| S2 QA Review Ready Slot Requests | Advising Student | s2qa.review@student.guc.edu.eg | Sprint2-QA-2026! | 97-80005 | CS | 5 |
| S2 QA Start New Draft | Advising Student | s2qa.start@student.guc.edu.eg | Sprint2-QA-2026! | 97-80001 | CS | 3 |
| S2 QA Wallet Payment | Advising Student | s2qa.wallet@student.guc.edu.eg | Sprint2-QA-2026! | 97-80011 | CS | 5 |
| Ziad Mostafa | Advising Student | eval.ziad.mostafa@student.guc.edu.eg | DevOnly-Commandos-2026! | 90-10010 | DMET | 1 |
| Dina Farouk | Advisor | dev.advisor2@guc.edu.eg | DevOnly-Commandos-2026! |  |  |  |
| Hadwa Pasha | Advisor | hadwa.hassan@guc.edu.eg | Unknown — not changed |  |  |  |
| Kareem Mansour | Advisor | dev.advisor3@guc.edu.eg | DevOnly-Commandos-2026! |  |  |  |
| Nadia Salem | Advisor | dev.advisor1@guc.edu.eg | DevOnly-Commandos-2026! |  |  |  |
| Omar ElSayed | Advisor | dev.advisor4@guc.edu.eg | DevOnly-Commandos-2026! |  |  |  |
| S2 QA Advisor One | Advisor | s2qa.advisor1@guc.edu.eg | Sprint2-QA-2026! |  |  |  |
| S2 QA Advisor Two | Advisor | s2qa.advisor2@guc.edu.eg | Sprint2-QA-2026! |  |  |  |
| Salma Nabil | Advisor | dev.advisor5@guc.edu.eg | DevOnly-Commandos-2026! |  |  |  |
| Hassan Adel | Coordinator | dev.coordinator@guc.edu.eg | DevOnly-Commandos-2026! |  |  |  |
| S2 QA Coordinator | Coordinator | s2qa.coordinator@guc.edu.eg | Sprint2-QA-2026! |  |  |  |
| Adham Nasser | Normal Student | eval.adham.nasser@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10023 | CS | 3 |
| Ahmed Khaled | Normal Student | eval.ahmed.khaled@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10005 | CS | 5 |
| Amira Hassan | Normal Student | eval.amira.hassan@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10003 | CS | 3 |
| Amr Sharaf | Normal Student | amr.sharaf@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10001 | CS | 1 |
| Dina Yasser | Normal Student | eval.dina.yasser@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10014 | DMET | 3 |
| Farah Nabil | Normal Student | eval.farah.nabil@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10008 | DMET | 7 |
| Hady Ashraf | Normal Student | eval.hady.ashraf@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10027 | CS | 7 |
| Hassan Ibrahim | Normal Student | eval.hassan.ibrahim@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10015 | CS | 5 |
| Heba Khaled | Normal Student | eval.heba.khaled@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10020 | DMET | 9 |
| Jana Essam | Normal Student | eval.jana.essam@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10028 | DMET | 7 |
| Karim Hossam | Normal Student | eval.karim.hossam@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10009 | CS | 9 |
| Khaled Magdy | Normal Student | eval.khaled.magdy@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10021 | CS | 1 |
| Lina Mohamed | Normal Student | eval.lina.mohamed@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10018 | DMET | 7 |
| Malak Hany | Normal Student | eval.malak.hany@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10024 | DMET | 3 |
| Mariam Fathy | Normal Student | eval.mariam.fathy@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10016 | DMET | 5 |
| Mohamed Tarek | Normal Student | eval.mohamed.tarek@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10007 | CS | 7 |
| Mostafa Ali | Normal Student | eval.mostafa.ali@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10013 | CS | 3 |
| Nada Sameh | Normal Student | eval.nada.sameh@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10010 | DMET | 9 |
| Nourhan Amr | Normal Student | eval.nourhan.amr@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10026 | DMET | 5 |
| Omar Sherif | Normal Student | eval.omar.sherif@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10011 | CS | 1 |
| Rana Ahmed | Normal Student | eval.rana.ahmed@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10022 | DMET | 1 |
| Reem Hussein | Normal Student | eval.reem.hussein@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10030 | DMET | 9 |
| S2 QA Normal mismatch | Normal Student | s2qa.mismatch@student.guc.edu.eg | Sprint2-QA-2026! | 97-80025 | CS | 5 |
| S2 QA Normal normal1 | Normal Student | s2qa.normal1@student.guc.edu.eg | Sprint2-QA-2026! | 97-80022 | CS | 5 |
| S2 QA Normal normal2 | Normal Student | s2qa.normal2@student.guc.edu.eg | Sprint2-QA-2026! | 97-80023 | CS | 5 |
| S2 QA Normal normal3 | Normal Student | s2qa.normal3@student.guc.edu.eg | Sprint2-QA-2026! | 97-80024 | CS | 5 |
| Salma Wael | Normal Student | eval.salma.wael@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10012 | DMET | 1 |
| Sara Adel | Normal Student | eval.sara.adel@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10006 | DMET | 5 |
| Seif Mahmoud | Normal Student | eval.seif.mahmoud@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10019 | CS | 9 |
| Swap QA Alternate Responder | Normal Student | swapqa.responder.alt@student.guc.edu.eg | DevOnly-Commandos-2026! | 99-99003 | CS | 5 |
| Swap QA Requester | Normal Student | swapqa.requester@student.guc.edu.eg | DevOnly-Commandos-2026! | 99-99001 | CS | 5 |
| Swap QA Responder | Normal Student | swapqa.responder@student.guc.edu.eg | DevOnly-Commandos-2026! | 99-99002 | CS | 5 |
| Swap QA Subject Mismatch | Normal Student | swapqa.mismatch@student.guc.edu.eg | DevOnly-Commandos-2026! | 99-99005 | CS | 5 |
| Swap QA Withdrawer | Normal Student | swapqa.withdrawer@student.guc.edu.eg | DevOnly-Commandos-2026! | 99-99004 | CS | 5 |
| Tarek Samir | Normal Student | eval.tarek.samir@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10017 | CS | 7 |
| Yassin Emad | Normal Student | eval.yassin.emad@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10025 | CS | 5 |
| Youssef Nader | Normal Student | eval.youssef.nader@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10004 | DMET | 3 |
| Youssef Omar | Normal Student | youssef.salaheldin@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10002 | CS | 1 |
| Zeyad Osama | Normal Student | eval.zeyad.osama@student.guc.edu.eg | DevOnly-Commandos-2026! | 91-10029 | CS | 9 |

## Every Sprint 2 requirement

Staff aliases below mean s2qa.ALIAS@guc.edu.eg; student aliases mean s2qa.ALIAS@student.guc.edu.eg. All these accounts use Sprint2-QA-2026!. Assigned advisor ownership still applies. Present/partial/missing refer to the previous code audit, not a new exhaustive runtime audit.

Test order matters: viewing/comparison/download tests should run before approvals, withdrawals, swaps and reversals consume their starting scenarios.

| Requirement | Audit status | Log in as | Student scenario | Test |
|---|---|---|---|---|
| 24 | Present | admin | — | Course offerings: duplicate Winter 2026 into the empty S2 QA Winter copy target; verify drafts, reset counts and duplicate handling. |
| 35 | Present | Student | normal3 | Submit a new swap request to group 9001 or 9002. |
| 36 | Present | Student | normal2; mismatch | normal2 should see the anonymous request from group 9001; mismatch must not see it because course sets differ. |
| 37 | Present | Student | normal2 | Accept normal1’s open request; verify both schedules and groups exchange once. Do this after checking list/filter scenarios. |
| 38 | Present | Student | normal1 | View own Open/Withdrawn history, then Completed after the exchange. |
| 39 | Present | Student | normal3 | Create then withdraw its own open request. |
| 40 | Present | Student | review2 | Submit a new CSEN 501 component change while Ready for Student Review. |
| 41 | Present | Student | review; review2 | Track own slot-change requests and staff decisions. |
| 42 | Present | Student | review2 | Withdraw its own newly submitted Pending request. |
| 43 | Present | advisor1; advisor2; coordinator | review; review2 | Open Slot Changes; list, search student ID/name/course, filter status/advisor/course/date, then open details. Advisor One should not get Advisor Two’s assigned-student request. |
| 44 | Present | advisor1; advisor2; coordinator | review; review2 | Open Slot Changes; list, search student ID/name/course, filter status/advisor/course/date, then open details. Advisor One should not get Advisor Two’s assigned-student request. |
| 45 | Present | advisor1; advisor2; coordinator | review; review2 | Open Slot Changes; list, search student ID/name/course, filter status/advisor/course/date, then open details. Advisor One should not get Advisor Two’s assigned-student request. |
| 46 | Present | advisor1; advisor2; coordinator | review; review2 | Open Slot Changes; list, search student ID/name/course, filter status/advisor/course/date, then open details. Advisor One should not get Advisor Two’s assigned-student request. |
| 47 | Present | advisor1; coordinator | review | Compare CSEN 501 alternatives; group 9002 has one remaining seat, group 9003 is full. Approve an available non-clashing replacement and check old/new capacities. |
| 48 | Present | advisor1; coordinator | review | Compare CSEN 501 alternatives; group 9002 has one remaining seat, group 9003 is full. Approve an available non-clashing replacement and check old/new capacities. |
| 59 | Partial | advisor1; coordinator | limit; mandatory; bachelor | Compare probation allowance 23, ordinary semester-5 allowance 30, failed/unattended reasons and Bachelor Project eligibility. Overview calculation defects from the audit remain. |
| 60 | Partial | advisor1; coordinator | bachelor; bachelorspring; mandatory | Winter bachelor is eligible and has an empty draft. Spring-intention student must be blocked in Winter; mandatory is academically ineligible. The season dropdown was intentionally removed. |
| 62 | Present | advisor1; coordinator | start; mandatory | Create start’s first draft with no preferences; mandatory has saved optional preferences to display. |
| 63 | Present | advisor1; coordinator | mandatory; limit | Select failed CSEN 301 before eligible others. CHEMP 102 has an approved removal. limit already has 23 mandatory hours selected against its 23-hour cap. |
| 64 | Present | advisor1 | limit; mandatory | Submit a new first-makeup removal request for a limit course; mandatory already has Pending/Approved/Rejected examples. An existing Pending course cannot be requested again. |
| 65 | Present | coordinator | mandatory; limit | Use Mandatory Removal Requests to list, search student ID/course/advisor, filter and open an individual request. |
| 66 | Present | coordinator | mandatory; limit | Use Mandatory Removal Requests to list, search student ID/course/advisor, filter and open an individual request. |
| 67 | Present | coordinator | mandatory; limit | Use Mandatory Removal Requests to list, search student ID/course/advisor, filter and open an individual request. |
| 68 | Present | coordinator | mandatory; limit | Use Mandatory Removal Requests to list, search student ID/course/advisor, filter and open an individual request. |
| 69 | Present | coordinator | mandatory; limit | Approve/reject a Pending removal with a response note; verify an approved mandatory row disappears from an unprocessed draft. |
| 70 | Present | advisor1; coordinator | draftslots; mandatory; limit | View eligible courses, add/remove a non-mandatory course, inspect hour counters, close/reopen the saved draft. Complete mandatory selections first; limit must not allow extra eligible courses. |
| 71 | Present | advisor1; coordinator | draftslots; mandatory; limit | View eligible courses, add/remove a non-mandatory course, inspect hour counters, close/reopen the saved draft. Complete mandatory selections first; limit must not allow extra eligible courses. |
| 72 | Present | advisor1; coordinator | draftslots; mandatory; limit | View eligible courses, add/remove a non-mandatory course, inspect hour counters, close/reopen the saved draft. Complete mandatory selections first; limit must not allow extra eligible courses. |
| 73 | Present | advisor1; coordinator | draftslots; mandatory; limit | View eligible courses, add/remove a non-mandatory course, inspect hour counters, close/reopen the saved draft. Complete mandatory selections first; limit must not allow extra eligible courses. |
| 74 | Present | advisor1; coordinator | draftslots; mandatory; limit | View eligible courses, add/remove a non-mandatory course, inspect hour counters, close/reopen the saved draft. Complete mandatory selections first; limit must not allow extra eligible courses. |
| 75 | Present | advisor1; coordinator | draftslots | CSEN 501 is selected without slots. View choices, assign each component, change one, remove one and check clashes/capacities. Group 9002 starts with one seat, 9003 is full. |
| 76 | Present | advisor1; coordinator | draftslots | CSEN 501 is selected without slots. View choices, assign each component, change one, remove one and check clashes/capacities. Group 9002 starts with one seat, 9003 is full. |
| 77 | Present | advisor1; coordinator | draftslots | CSEN 501 is selected without slots. View choices, assign each component, change one, remove one and check clashes/capacities. Group 9002 starts with one seat, 9003 is full. |
| 78 | Present | advisor1; coordinator | draftslots | CSEN 501 is selected without slots. View choices, assign each component, change one, remove one and check clashes/capacities. Group 9002 starts with one seat, 9003 is full. |
| 79 | Missing action | advisor1; coordinator | draftslots; review; processed; reopened | NOT IMPLEMENTED: validation, mark review-ready, process and reopen actions cannot be tested end-to-end. Seeded statuses test display/access only. |
| 80 | Missing action | advisor1; coordinator | draftslots; review; processed; reopened | NOT IMPLEMENTED: validation, mark review-ready, process and reopen actions cannot be tested end-to-end. Seeded statuses test display/access only. |
| 81 | Missing action | advisor1; coordinator | draftslots; review; processed; reopened | NOT IMPLEMENTED: validation, mark review-ready, process and reopen actions cannot be tested end-to-end. Seeded statuses test display/access only. |
| 82 | Missing action | advisor1; coordinator | draftslots; review; processed; reopened | NOT IMPLEMENTED: validation, mark review-ready, process and reopen actions cannot be tested end-to-end. Seeded statuses test display/access only. |
| 83 | Partial | advisor1; advisor2 | draftslots; limit; wallet | Submit a new eligible, non-reserved course request for draftslots. limit must reject extra hours. wallet has a repeated-course example at EGP 1,000/hour; new courses cost EGP 800/hour. |
| 84 | Present | coordinator | draftslots; wallet; gateway; defer | Extra Hours Requests: list/details, search student ID, filter and decide Pending requests with a note. Filter/decision validation gaps noted in the audit remain. |
| 85 | Present | coordinator | draftslots; wallet; gateway; defer | Extra Hours Requests: list/details, search student ID, filter and decide Pending requests with a note. Filter/decision validation gaps noted in the audit remain. |
| 86 | Partial | coordinator | draftslots; wallet; gateway; defer | Extra Hours Requests: list/details, search student ID, filter and decide Pending requests with a note. Filter/decision validation gaps noted in the audit remain. |
| 87 | Partial | coordinator | draftslots; wallet; gateway; defer | Extra Hours Requests: list/details, search student ID, filter and decide Pending requests with a note. Filter/decision validation gaps noted in the audit remain. |
| 88 | Partial | Student | wallet; gateway; defer | Open the approved extra-hours request and inspect courses, hours, prices and total. The student unit-price display is incomplete. |
| 90 | Present | Student | wallet; defer | Choose Pay Now for wallet or defer to installment for defer; approval alone must not activate hours. |
| 91 | Present | Student | laila.fawzy; karim.nabil; dina.hossam; tarek.mahfouz | Stripe-hosted test Checkout handles card success/decline/cancellation; a signed webhook marks successful card payments Paid and activates courses. The wallet account has enough balance for its approved charge. |
| 92 | Partial | Student | defer | Choose installment deferral; verify a deferred charge and activated courses without a wallet debit. Shared activation defects remain. |
| 93 | Present | Student | karim.nabil; dina.hossam | After a Stripe decline or cancellation, retry through Stripe Checkout. The awaiting-card account remains available for a fresh attempt. |
| 94 | Present | Student | finance; wallet; defer | View and download paid receipt versus deferred confirmation; finance has both immediately. Download before refund/cancellation. |
| 95 | Partial | Student; advisor1; advisor2; coordinator | wallet; gateway; defer; finance | Inspect current request/settlement statuses and attempt history; complete decision history/request-details endpoint remains partial. |
| 96 | Present | advisor1 | draftslots | Withdraw its Pending CSEN 503 extra-hours request before the coordinator approves/rejects it. |
| 97 | Present | Student | finance | View own paid and deferred financial history, then repeat after refund/cancellation. |
| 98 | Present | admin; coordinator | finance | Financial Records: list, search student ID/request/reference, filter option/status/date and open paid/deferred details. Coordinator access is under Extra Hours Requests → Financial Records. |
| 99 | Present | admin; coordinator | finance | Financial Records: list, search student ID/request/reference, filter option/status/date and open paid/deferred details. Coordinator access is under Extra Hours Requests → Financial Records. |
| 100 | Present | admin; coordinator | finance | Financial Records: list, search student ID/request/reference, filter option/status/date and open paid/deferred details. Coordinator access is under Extra Hours Requests → Financial Records. |
| 101 | Present | admin; coordinator | finance | Financial Records: list, search student ID/request/reference, filter option/status/date and open paid/deferred details. Coordinator access is under Extra Hours Requests → Financial Records. |
| 102 | Present | admin; coordinator | finance | Refund the seeded paid wallet receipt and cancel the unpaid deferred charge. Each must work once only and revoke the corresponding approved course/hours. These are synthetic fixtures. |
| 103 | Present | advisor1 | plandraft | Use Graduation Plan Builder to create/update/delete private drafts; allocate remaining CSEN 1001 and HUMA 1001 to published Spring offerings. Advisor Two must not see Advisor One’s private draft. |
| 104 | Present | advisor1 | plandraft | Use Graduation Plan Builder to create/update/delete private drafts; allocate remaining CSEN 1001 and HUMA 1001 to published Spring offerings. Advisor Two must not see Advisor One’s private draft. |
| 105 | Present | advisor1 | plandraft | Use Graduation Plan Builder to create/update/delete private drafts; allocate remaining CSEN 1001 and HUMA 1001 to published Spring offerings. Advisor Two must not see Advisor One’s private draft. |
| 106 | Present | advisor1 | plandraft | Use Graduation Plan Builder to create/update/delete private drafts; allocate remaining CSEN 1001 and HUMA 1001 to published Spring offerings. Advisor Two must not see Advisor One’s private draft. |
| 107 | Present | advisor1 | plandraft | Submit a complete plan; verify Submitted is read-only. Incomplete allocations should be rejected. |
| 108 | Present | advisor1 | exitnew | Request an exit exam for failed CSEN 1003, its only remaining course with no future published repeat; provide an explanation. |
| 109 | Present | coordinator | exitpending | Approve or reject the Pending exit-exam request with a response note. |
| 110 | Present | coordinator; advisor1; advisor2 | plansubmitted; planaccepted | List/search/filter submitted graduation plans by student ID, advisor and decision/state; verify private drafts remain owner-only. |
| 111 | Present | coordinator; advisor1; advisor2 | plansubmitted; planaccepted | List/search/filter submitted graduation plans by student ID, advisor and decision/state; verify private drafts remain owner-only. |
| 112 | Present | coordinator; advisor1; advisor2 | plansubmitted; planaccepted | List/search/filter submitted graduation plans by student ID, advisor and decision/state; verify private drafts remain owner-only. |
| 113 | Present | coordinator; advisor2 | plansubmitted | Accept with a note, or reject with a note and reopen/correct/resubmit as Advisor Two. Use separate draft/submission attempts to test both branches. |
| 114 | Present | Student | planaccepted; plansubmitted | planaccepted can view its Accepted plan; plansubmitted must not see an unaccepted plan. |
| 115 | Present | Student | exitpending; exitapproved; exitrejected | View each student’s own exit-exam status and coordinator response. |
| 116 | Present | Student | processed; normal1 | Authorize your own Google account and synchronize the processed schedule. Requires real Google OAuth configuration and consent; no test calendar credentials were created. |
| 117 | Partial | Student | normal1; review; wallet; defer; finance; planaccepted; exitpending | Check relevant own notifications before/after swap, slot decision, payment/deferral/refund, plan and exit decisions. Processing/reopening hooks remain incomplete. |
| 118 | Present | Student | limit | Probation negative/allowance case is prepared, but warning-email positive case is NOT fully configured: needs two consecutive completed assessments, an assessment term and real deliverable GUC email/SMTP. No email was sent. |
| 119 | Present | advisor1; advisor2; coordinator | review2; start | As review2, submit/withdraw a slot request and check Advisor Two notifications. Reassign start through coordinator student-advisor management to test the new assigned advisor notification. |
| 120 | Partial | coordinator | plandraft; exitnew; limit; draftslots | Perform a new plan submission, exit-exam request, mandatory removal request or extra-hours request and inspect coordinator notifications. Financial-reversal notification integration remains incomplete. |
| 121 | Present | advisor1; advisor2; coordinator | start; mandatory; draftslots | Open assigned drafts are prepared. Automatic reminders run only within seven days of the current advising deadline (December 15, 2026); dates were preserved, so this is time-dependent. |
| 122 | Present | coordinator | All s2qa students | Pending Work dashboard: group/filter students, drafts, slot/removal/extra requests, payment choices and graduation/exit work. |
| 123 | Partial | admin; coordinator | processed; reopened; review | View the seeded per-student/global lifecycle history. Automatic generation from real processing/reopening remains blocked by missing Req 81–82. |
| 124 | Present | admin; coordinator | processed; reopened; review | Schedule Audit: filter action/date, search student ID or S2 QA staff name/email, export the filtered results. |
| 125 | Present | admin; coordinator | processed; reopened; review | Schedule Audit: filter action/date, search student ID or S2 QA staff name/email, export the filtered results. |
| 126 | Present | admin; coordinator | processed; reopened; review | Schedule Audit: filter action/date, search student ID or S2 QA staff name/email, export the filtered results. |
| 127 | Present | admin; coordinator | finance | Filter Financial Records then export CSV and compare with the displayed paid/deferred/refunded/cancelled records. |
