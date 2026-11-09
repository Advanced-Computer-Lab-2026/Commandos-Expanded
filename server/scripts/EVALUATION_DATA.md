# Evaluation database

Source: **CSEN 704 University Scheduling System Requirements.xlsx**, worksheets **Evaluation DB** and **MET and DMET Curriculum**.

The October 2026 dataset contains 47 active accounts: 10 advising students, 30 normal students, 5 advisors, 1 coordinator and 1 administrator. All accounts use `DevOnly-Commandos-2026!`. These are evaluation accounts, not production credentials.

The current term is Winter 2026, academic year 2026/2027. Advising and normal-student swap deadlines are December 15, 2026. Student semesters are 1, 3, 5, 7 and 9, matching Winter registration.

Advising scenarios:

| Student | Workflow | Schedule |
| --- | --- | --- |
| Ali Hatem | Draft | Advising draft; probation credit allowance |
| Basel Nasser | Reopened | Retained advising schedule, hidden from student until processed |
| Dalia Ibrahim | Ready for Student Review | Complete advising schedule |
| Fares Hussein | Processed | Retained processed advising schedule, visible to student |
| Other six advising students | Not Started | No schedule yet |

After the October 9 reset, all schedule templates and academic-term course offerings have been removed. All 30 normal students have no schedule, no workflow status, and the blocking step Schedule not assigned. The four advising schedules retain their saved course and slot snapshots. Amr Sharaf and Youssef Omar both have CS majors. Registered-hour totals equal the sum of selected-course credits.

The catalogue includes all 65 uniquely coded curriculum courses and 10 clearly labelled evaluation electives. The workbook lists elective placeholders with `xxxx` codes, so `EVAL-CS-01` through `EVAL-CS-05` and `EVAL-DMET-01` through `EVAL-DMET-05` are sample records, not official GUC course codes. Ninth-semester schedules use two sample electives; tenth-semester electives remain in the catalogue.

Academic histories follow the curriculum's major-specific semester placement, including Computer Graphics in semester 5 for DMET and semester 7 for CS. The workbook lists English courses separately without specifying semesters; this dataset places AS, SM, CPS and RPW in semesters 1–4 respectively. German follows levels 1–4. The workbook supplies no coded eighth-semester bachelor-project course, so no project code or grade is invented. Curriculum course credit hours equal lecture + tutorial + lab hours.

Students beyond semester 1 initially have dated passing results with grades B or D. First-semester students have no completed results. Remaining courses are computed by the application from the catalogue, completed results and current schedule; there is no separate remaining-course table. Draft and Reopened schedules remain hidden from students. Processed and Reopened are separate workflow statuses; Processed schedules are visible.

The subsequent `addEvaluationScenarios.js` fixtures change Ali Hatem's EDPT 201 result to F and CHEMP 102 result to U, and Basel Nasser's CSEN 301 result to F and ELCT 301 result to U. Passing cache entries are removed for those subjects, failed/unattended references are updated, and both courses become mandatory retakes in each student's retained advising schedule. Ali registers 18 credits; Basel registers 16. Courses displaced by the retakes return to remaining courses, including Basel's CSEN 503 whose CSEN 301 prerequisite is no longer passed. GPA is recomputed using B=2, D=4 and F/U=5 for these evaluation results.

Each of the ten advising students also receives simulated wallet records: two EGP 1,600 payment debits and one EGP 1,600 refund credit, at distinct timestamps, linked to explicit extra-hours requests. The inferred opening wallet balance is EGP 5,000 and the final balance is EGP 3,400. These are evaluation ledger fixtures; they do not execute a payment gateway or activate additional current courses. Normal students are unchanged. The script defaults to preview, requires `--apply --output=<backup/report prefix>` to write, saves a pre-change backup, and rejects existing wallet histories rather than overwriting them.

`populateEvaluation.js` defaults to a local preview. `--apply` writes only to the empty `test` database, validates every document, and inserts the dataset in one transaction. It refuses to overwrite nonempty target collections. Do not run the ordinary seed command over this evaluation dataset.

`verifyEvaluation.js` performs read-only checks of role/status counts, all passwords, student profiles, available student schedules, advising academic histories, prerequisite satisfaction, registered-credit totals and slot capacities. `--report=<path>` saves the verified user table as JSON, without password hashes or authentication tokens.

`resetEvaluationSchedules.js --apply --backup=<new path>` backs up affected records before applying the requested reset in a transaction. Grades, completed courses, passwords, and wallet balances are verified unchanged. `verifyEvaluation.js` now checks the post-reset evaluation state.
