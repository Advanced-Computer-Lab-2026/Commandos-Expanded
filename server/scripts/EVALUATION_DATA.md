# Evaluation database

Source: **CSEN 704 University Scheduling System Requirements.xlsx**, worksheets **Evaluation DB** and **MET and DMET Curriculum**.

The October 2026 dataset contains 47 active accounts: 10 advising students, 30 normal students, 5 advisors, 1 coordinator and 1 administrator. All accounts use `DevOnly-Commandos-2026!`. These are evaluation accounts, not production credentials.

The current term is Winter 2026, academic year 2026/2027. Advising and normal-student swap deadlines are December 15, 2026. Student semesters are 1, 3, 5, 7 and 9, matching Winter registration.

Advising scenarios:

| Student | Workflow | Schedule |
| --- | --- | --- |
| Ali Hatem | Draft | Advising draft; probation credit allowance |
| Basel Nasser | Draft | Advising draft; probation credit allowance |
| Dalia Ibrahim | Ready for Student Review | Complete advising schedule |
| Fares Hussein | Processed and Reopened | Reopened advising schedule with processing metadata and activity history |
| Other six advising students | Not Started | No schedule yet |

Every normal student has a processed standard schedule linked to a published template. Amr Sharaf and Youssef Omar both have CS majors. Registered-hour totals equal the sum of selected-course credits. Offering capacities track assigned slots.

The catalogue includes all 65 uniquely coded curriculum courses and 10 clearly labelled evaluation electives. The workbook lists elective placeholders with `xxxx` codes, so `EVAL-CS-01` through `EVAL-CS-05` and `EVAL-DMET-01` through `EVAL-DMET-05` are sample records, not official GUC course codes. Ninth-semester schedules use two sample electives; tenth-semester electives remain in the catalogue.

Academic histories follow the curriculum's major-specific semester placement, including Computer Graphics in semester 5 for DMET and semester 7 for CS. The workbook lists English courses separately without specifying semesters; this dataset places AS, SM, CPS and RPW in semesters 1–4 respectively. German follows levels 1–4. The workbook supplies no coded eighth-semester bachelor-project course, so no project code or grade is invented. Curriculum course credit hours equal lecture + tutorial + lab hours.

Students beyond semester 1 have dated passing course results from prior semesters, with grades B (GPA 2.0) or D (GPA 4.0 for the two probation scenarios). First-semester students have no completed results. Remaining courses are computed by the application from the catalogue, completed results and current schedule; there is no separate remaining-course table. Draft and reopened schedules retain the application's existing student-view restrictions.

`populateEvaluation.js` defaults to a local preview. `--apply` writes only to the empty `test` database, validates every document, and inserts the dataset in one transaction. It refuses to overwrite nonempty target collections. Do not run the ordinary seed command over this evaluation dataset.

`verifyEvaluation.js` performs read-only checks of role/status counts, all passwords, student profiles, available student schedules, advising academic histories, prerequisite satisfaction, registered-credit totals and slot capacities. `--report=<path>` saves the verified user table as JSON, without password hashes or authentication tokens.
