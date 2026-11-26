# Users-only development seed

The seed now contains **37 User records and zero records for every other model**.
The initial users-only fixture change left the live Atlas database untouched.
On October 2, 2026, a separately requested one-time database cleanup removed all
250 non-user documents from the configured `test` database. All 36 users and their
credentials were preserved; course-history references were cleared on 29 users
because the referenced courses were deleted. A recovery backup was saved locally.
Verification found zero documents in every non-user collection. The seed command
was not run during cleanup. Removing fixtures alone does not delete previously
inserted records. Running this seed later creates missing users and reuses existing
users without resetting their passwords, histories, advisor flags or other edits.

From `server`, when you are ready:

```sh
npm run seed
```

`npm run test:seed` validates the fixture locally without a database connection.
`npm run seed:verify` explicitly reads the configured database. Neither runs at
server startup. The seed never clears collections or changes models or `.env`.

## Login credentials and complete account list

All accounts use the development-only password **`DevOnly-Commandos-2026!`**.
Passwords are stored as bcrypt hashes. A shell `SEED_DEV_PASSWORD` override changes
the password only for newly created accounts. Existing accounts retain their
passwords. These are fictional identities; no email is sent by the seed.

| Full name | Email | Role | Student ID |
| --- | --- | --- | --- |
| Mariam Saad | dev.admin@guc.edu.eg | Administrator | — |
| Hassan Adel | dev.coordinator@guc.edu.eg | Coordinator | — |
| Nadia Salem | dev.advisor1@guc.edu.eg | Advisor | — |
| Kareem Mansour | dev.advisor2@guc.edu.eg | Advisor | — |
| Dina Farouk | dev.advisor3@guc.edu.eg | Advisor | — |
| Omar ElSayed | dev.advisor4@guc.edu.eg | Advisor | — |
| Salma Nabil | dev.advisor5@guc.edu.eg | Advisor | — |
| Amira Hassan | dev.amira.hassan@student.guc.edu.eg | Normal Student | 99-90001 |
| Youssef Nader | dev.youssef.nader@student.guc.edu.eg | Normal Student | 99-90002 |
| Farida Adel | dev.farida.adel@student.guc.edu.eg | Normal Student | 99-90003 |
| Mahmoud Tarek | dev.mahmoud.tarek@student.guc.edu.eg | Normal Student | 99-90004 |
| Nour Hesham | dev.nour.hesham@student.guc.edu.eg | Normal Student | 99-90005 |
| Karim Fouad | dev.karim.fouad@student.guc.edu.eg | Normal Student | 99-90006 |
| Leila Sherif | dev.leila.sherif@student.guc.edu.eg | Normal Student | 99-90007 |
| Ahmed Zaki | dev.ahmed.zaki@student.guc.edu.eg | Normal Student | 99-90008 |
| Hana Wael | dev.hana.wael@student.guc.edu.eg | Normal Student | 99-90009 |
| Mostafa Samir | dev.mostafa.samir@student.guc.edu.eg | Normal Student | 99-90010 |
| Sara Nabil | dev.sara.nabil@student.guc.edu.eg | Normal Student | 99-90011 |
| Adam Khaled | dev.adam.khaled@student.guc.edu.eg | Normal Student | 99-90012 |
| Maya Saleh | dev.maya.saleh@student.guc.edu.eg | Advising Student | 99-90013 |
| Omar Yassin | dev.omar.yassin@student.guc.edu.eg | Advising Student | 99-90014 |
| Malak Fathy | dev.malak.fathy@student.guc.edu.eg | Advising Student | 99-90015 |
| Ziad Emad | dev.ziad.emad@student.guc.edu.eg | Advising Student | 99-90016 |
| Reem Kamal | dev.reem.kamal@student.guc.edu.eg | Advising Student | 99-90017 |
| Seif Mostafa | dev.seif.mostafa@student.guc.edu.eg | Advising Student | 99-90018 |
| Jana Ashraf | dev.jana.ashraf@student.guc.edu.eg | Advising Student | 99-90019 |
| Ali Hatem | dev.ali.hatem@student.guc.edu.eg | Advising Student | 99-90020 |
| Lina Gamal | dev.lina.gamal@student.guc.edu.eg | Advising Student | 99-90021 |
| Tamer Hossam | dev.tamer.hossam@student.guc.edu.eg | Advising Student | 99-90022 |
| Nadine Amr | dev.nadine.amr@student.guc.edu.eg | Advising Student | 99-90023 |
| Basel Nasser | dev.basel.nasser@student.guc.edu.eg | Advising Student | 99-90024 |
| Heba Essam | dev.heba.essam@student.guc.edu.eg | Normal Student (inactive) | 99-90025 |
| Rami Ayman | dev.rami.ayman@student.guc.edu.eg | Normal Student (inactive) | 99-90026 |
| Dalia Ibrahim | dev.dalia.ibrahim@student.guc.edu.eg | Advising Student | 99-90027 |
| Fares Hussein | dev.fares.hussein@student.guc.edu.eg | Advising Student | 99-90028 |
| Rana Magdy | dev.rana.magdy@student.guc.edu.eg | Advising Student | 99-90029 |

## Fresh-user fixture details and testing

- Administrator: create/edit terms and create/view/edit/delete catalogue courses.
- Coordinator: view student details and add/remove/assign/reassign advisors.
- The original five advisors start in the advising roster (`isAdvisingActive: true`) and may log in.
- Ahmed Samir (`dev.ahmed.samir@guc.edu.eg`) is an additional staff account
  with no role and `isAdvisingActive: false`, ready for a coordinator to add by email.
  He is absent from the advisor list until Add Advisor assigns his Advisor role.
  He uses the same development password listed above. Rerunning the seed preserves
  his roster membership after testing.
- Basel Nasser starts with no assigned advisor for assignment testing. Other
  advising students reference the saved IDs of advisors 1–3, cycling in name order.
- Normal students are semester 3; advising students are semester 5; inactive
  students are semester 5; seniors are semester 10. All have faculty MET. Majors
  alternate CS/DMET within each group; the seniors are CS, DMET, CS respectively.
- Maya, Omar, Malak and Ziad have GPA 3.8 and Probation standing. Other students
  have GPA 1.8 and Good Academic Standing. Advising allowances are 18 hours;
  normal allowances are 34. Student wallet balances start at 2,500.
- Fresh users have `workflowStatus: Not Started`, `blockingStep: None` and empty
  completed/failed/unattended course arrays. There are no references to courses,
  terms, offerings, schedules or financial records in this fixture.
- Heba and Rami are deliberately inactive; their login should be rejected.

Login sends administrators to `/admin/academic-terms` and coordinators to
`/coordinator/students`. Staff navigation provides Students and, for coordinators,
Advisor management. Select View details in the directory to open a student and
assign/reassign an advisor. Administrators have a Students link in their sidebar
and can view details but cannot change advisor assignments. Directory links use
actual MongoDB user IDs automatically. Unauthenticated staff routes return to login.
Advisor logins open `/advisor/dashboard`; both student types open
`/student/dashboard`. All roles can open their own profile using `/profile` or
the sidebar profile link.
Empty non-user fixtures mean schedule/payment/history examples must be created
through implemented features before testing dependent workflows.

The advisor roster flags and clean histories above describe newly inserted users.
Existing users retain their live values because the seed remains non-overwriting.
Stable document identities, unique emails and reserved student IDs are preserved.
