# Shared development data

This explicit seed uses the existing 16 Mongoose models and the database selected
by `MONGO_URI` in `server/.env`. It never runs during application startup.

## Commands and accounts

From `server`:

```sh
npm run seed
npm run seed:verify
npm run test:seed
```

Both database commands accept `-- --report=/absolute/path/report.json` for counts,
relationship checks and collection fingerprints. `seed:verify` is read-only.

Development-only password: **`DevOnly-Commandos-2026!`**

| Role | Email |
| --- | --- |
| Administrator | `dev.admin@guc.edu.eg` |
| Coordinator | `dev.coordinator@guc.edu.eg` |
| Advisors (five) | `dev.advisor1@guc.edu.eg` through `dev.advisor5@guc.edu.eg` |
| Normal student example | `dev.amira.hassan@student.guc.edu.eg` |
| Advising student with a draft conflict | `dev.maya.saleh@student.guc.edu.eg` |
| Student with paid extra hours | `dev.seif.mostafa@student.guc.edu.eg` |
| Student with deferred extra hours | `dev.jana.ashraf@student.guc.edu.eg` |
| Senior with an approved exit exam | `dev.fares.hussein@student.guc.edu.eg` |

All fixture accounts use that password, stored only as a bcrypt hash. Set
`SEED_DEV_PASSWORD` in the shell before the first seed to choose a different
development password (minimum 12 characters). Existing passwords are never reset.
Heba Essam and Rami Ayman are deliberately inactive historical students; their
accounts must not log in. Names and accounts are fictional. No email is sent.

## Models, collections and relationships

The schema files are authoritative; these are the important fields used by this
dataset. All models have Mongoose timestamps. Embedded slots, preferences,
completed courses and plan entries remain embedded, not separate collections.

| Model | Collection | Important fields and references |
| --- | --- | --- |
| AcademicTerm | academicterms | Unique `name`, `academicYear`, `season`, term/teaching start and end, `advisingDeadline`, `normalStudentSwapDeadline`, `isCurrent` |
| Course | courses | Unique uppercase `code`, `name`, credits and contact hours, `courseType`, faculty/major, recommended semester, offering season; `prerequisites` → Course and cached `prerequisiteCodes` |
| User | users | Unique GUC `email`, bcrypt `password`, name, role, active flag; student ID, major, semester, GPA, academic standing, workflow, allowance/wallet; advisor → User; completed/failed/unattended courses → Course |
| CourseOffering | courseofferings | Unique course/term pair → Course and AcademicTerm; academic year/season, instructor names, eligible major/semester groups, publication flag, embedded component slots with room/time/group/capacity |
| ScheduleTemplate | scheduletemplates | Term → AcademicTerm, major, semester, study group, publication flag; course IDs → Course; slot snapshots reference CourseOffering and its actual embedded slot IDs |
| Schedule | schedules | Unique student/term → User and AcademicTerm; Standard/Advising type, lifecycle status/version; selected courses → Course; assigned slots → CourseOffering/embedded slot; credit totals, issues, processor → User |
| StudentPreference | studentpreferences | Unique student/term → User and AcademicTerm; preferred/avoided days, times, groups, days off, priorities and note |
| SwapRequest | swaprequests | Requester/responder → User, term → AcademicTerm, requester schedule → Schedule; source/desired groups and course codes; Open/Completed/Withdrawn/Expired lifecycle |
| SlotChangeRequest | slotchangerequests | Student/advisor/resolver → User, term → AcademicTerm, schedule → Schedule, course → Course; current/replacement embedded slot snapshots; decision and response |
| ExtraHoursRequest | extrahoursrequests | Student/advisor/reviewer → User, term → AcademicTerm; requested courses → Course with rate/subtotal; coordinator decision, settlement status/option and activation |
| FinancialRecord | financialrecords | Student/reverser → User, request → ExtraHoursRequest; amount, record type, settlement option/status, transaction/deferred references, reversal details |
| GraduationPlan | graduationplans | Student/advisor/reviewer → User; Private Draft/Submitted/Accepted/Rejected status; term plans containing Course references, cached codes/credits and exit-exam flags |
| ExitExamRequest | exitexamrequests | Student/advisor/reviewer → User, course → Course; reason, Pending/Approved/Rejected status and coordinator response |
| MandatoryRemovalRequest | mandatoryremovalrequests | Student/advisor/reviewer → User, course → Course, term → AcademicTerm; reason category/details, decision and response |
| Notification | notifications | Recipient → User; title/message, notification type, link and read flag |
| ActivityLog | activitylogs | Student/staff member → User; cached student/staff identifiers, action, version/date and metadata containing an actual Schedule ID; existing student ID/action/date indexes |

There are no separate Department, Program, Instructor, Room or Section models.
Faculty/major are Course/User values; rooms and instructor names are offering slot
fields. The seed does not invent collections or fields for those concepts.

## Dependency order

1. Courses in prerequisite order, then academic terms.
2. Administrator, coordinator and advisors; then students with saved course and
   advisor references.
3. Course offerings and their generated embedded slot IDs.
4. Schedule templates, schedules, preferences, swaps and slot-change requests.
5. Extra-hours requests and linked financial records.
6. Exit-exam requests, graduation plans and mandatory-removal requests.
7. Activity logs and notifications.

Every relationship uses an ID returned from an existing or newly saved document.
Deterministic namespaced IDs identify fixture documents themselves; relationship
IDs are never invented. Slot snapshots use the IDs of saved offering subdocuments.

## Scenarios

- Five terms span Winter 2025 through Summer 2027. Winter 2026 is current only if
  no current term already exists. Winter 2025/Spring 2026 are historical, and the
  2027 terms are future. Dates and enum values follow the existing schema.
- Fifty courses include 38 core, ten development electives and two humanities
  courses, both CS and DMET majors, prerequisite chains and different seasons.
- Thirty-six users include seven staff, twelve normal students, twelve advising
  students, two inactive historical students and three senior advising students.
- Twenty-six offerings, eight published standard templates and 26 schedules
  cover published/unpublished offerings, available/full slots, normal/advising
  schedules and historical schedules.
- Exactly one Draft schedule, Maya Saleh's, deliberately has overlapping lectures
  and a clear validation issue. All other schedules are conflict-free. No room or
  instructor is double-booked. Slot occupancy is derived from actual schedules.
- Requests cover open/completed/withdrawn/expired swaps; pending/approved/rejected/
  withdrawn slot changes; pending/rejected coordinator decisions; awaiting payment,
  paid, deferred, failed, cancelled and refunded extra hours. Only paid/deferred
  approved hours are activated. Wallet payment is reflected in the student's balance.
- Graduation plans cover all four states; exit exams and mandatory removals cover
  pending/approved/rejected. Approved actions are reflected in the related data.
- `DEVE 710 — Research Skills Seminar` has no inbound references and is suitable
  for testing deletion. Core courses with references demonstrate protected deletion.

This is a dated October 2026 fixture. Advising and normal-student swap deadlines
are October 31 and November 7, 2026 respectively. The script respects existing
deadline hooks; it does not bypass them or silently move deadlines. After deadlines
pass, deliberately maintain the term/scenario dates before recreating open workflows.

## Source interpretation and model limitations

The MET/DMET Curriculum sheet in the supplied requirements workbook informed the
core catalogue. It is a development dataset, not an official complete import.
The workbook has contact hours but no separate credit-hours column: fixture credit
hours use the sum of lecture/tutorial/lab hours. Verify institutional credits before
using these values for real advising. `DEVE 701`–`DEVE 710` are fictional electives.

The workbook includes semesters 9–10 while Course restricts recommended semester
to 1–8; the catalogue uses supported semesters 1–7. The duplicate `DMET 502` entries
are represented by one Both-major/Both-season course. Its contact hours total six,
correcting the sheet's inconsistent zero total. `DMET603` is normalized to `DMET 603`.
These adjustments change fixture values, never schemas. Histories, prices, grades,
student progress and plans are illustrative, not authoritative academic records.

## Shared-database safety and verification

The script creates only missing documents. It first finds deterministic fixture
IDs and then stable natural keys (including course code, term name, email and
existing compound keys). Matching documents are reused without updates. Ambiguous
matches, reserved student-ID collisions or invalid relationships fail visibly.
It never resets another developer's edits, even when verification then fails.
Partial runs can be resumed; the operation is not one all-or-nothing transaction.

No drop, collection-wide deletion, automatic startup seed, environment edit or
schema edit is performed. MongoDB creates collections through document inserts;
declared indexes are created only after a model has data. Production mode and
sample/system database names are refused. The URI is read from the existing
environment and never printed or written to reports.

Post-insertion checks reload all model collections, validate fixture documents,
check all reference fields (including nested arrays), and exercise `populate()`.
They also verify prerequisite cycles/caches, selected-course prerequisites, complete
component hours, actual slot membership/caches, seat counts, resource conflicts,
credit arithmetic, payment activation, request outcomes and activity snapshots.
Reports include fingerprints so consecutive runs can prove zero document changes.

Offline tests validate the entire fixture against the real schemas and test
dependency IDs, topological prerequisite order and timetable allocation. These
do not require database access. `seed:verify` checks the fixture as originally
designed; intentional developer edits can require corresponding scenario changes.

## Execution report — October 2, 2026

The configured URI selected the database **`test`**. All 16 application collections
were empty at preflight. The first run inserted 286 documents successfully:

| Model | Collection | Inserted / final count |
| --- | --- | ---: |
| AcademicTerm | academicterms | 5 |
| ActivityLog | activitylogs | 45 |
| Course | courses | 50 |
| CourseOffering | courseofferings | 26 |
| ExitExamRequest | exitexamrequests | 3 |
| ExtraHoursRequest | extrahoursrequests | 8 |
| FinancialRecord | financialrecords | 5 |
| GraduationPlan | graduationplans | 4 |
| MandatoryRemovalRequest | mandatoryremovalrequests | 3 |
| Notification | notifications | 35 |
| Schedule | schedules | 26 |
| ScheduleTemplate | scheduletemplates | 8 |
| SlotChangeRequest | slotchangerequests | 4 |
| StudentPreference | studentpreferences | 24 |
| SwapRequest | swaprequests | 4 |
| User | users | 36 |

The second run inserted zero documents, reused all 286 and had identical document
fingerprints for all 16 collections. All 1,639 references resolved. Schema,
prerequisite, capacity, resource-conflict, credit, payment and populate checks passed.
No database insertion validation errors occurred. Workbook ambiguities were resolved
in fixture data as documented above, before insertion.

The explicit API test (`node --test tests/seed.integration.test.js`, from `server`)
passed against the populated database. It logged in all five roles, rejected an
inactive user, retrieved terms and course details, tested separate catalogue pages
and elective filtering, persisted and reread seeded term/course edits, created new
terms/courses, protected a referenced course from deletion, and deleted the unused
DEVE 710 course. It restored edited values and DEVE 710 with its original identity,
and removed only temporary QA records. Restoration may advance audit timestamps;
the zero-change rerun comparison was performed before these deliberate API edits.
The API test is explicit and is not part of ordinary startup or offline tests.
Final read-only verification after API cleanup passed with all 286 documents and
all 1,639 references intact.

Four offline seed tests and 23 existing admin tests passed. Hash comparison
confirmed that `server/.env` and all model files were unchanged by this seeding task.
Earlier feature work already present in the working tree was preserved.

Created files: `seedCatalogue.js`, `seedSupport.js`, `seedScenarios.js`,
`verifySeed.js`, this guide, `../tests/seed.test.js` and
`../tests/seed.integration.test.js`.
Modified files: the existing `seed.js`, `../package.json` (seed-related commands),
and the root `README.md` (seed documentation).
