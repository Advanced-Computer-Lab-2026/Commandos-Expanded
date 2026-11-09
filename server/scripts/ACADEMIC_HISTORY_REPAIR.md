# Academic history repair (requirements 54–56 and 61)

The history page, transcript, PDF and mandatory candidates read recorded attempts and legacy completed-course rows. Passing attempts clear stale mandatory references without removing historical failures. Unknown grades do not award credits. Approved removals affect the selected student and term only.

Preview the existing `test` database from the server directory:

```powershell
node scripts/repairAcademicHistory.js
```

To also populate empty fictional advising users created by `seedScenarios.js`:

```powershell
node scripts/repairAcademicHistory.js --demo
```

Apply the previewed repair with a new backup filename:

```powershell
node scripts/repairAcademicHistory.js --demo --apply --backup=academic-history-backup.json
```

The backup uses MongoDB Extended JSON to preserve ObjectIds and snapshots the four academic fields before writes. Keep it private; it is ignored by Git. A backup file is never overwritten. Each update compares the original fields so concurrent changes cannot be overwritten. Rerunning the repair is idempotent.

The script repairs only Advising Student academic fields. It does not change accounts, passwords, advisor assignments, GPA, wallet, or scheduling records. Demo data is restricted to empty reserved `dev.*` accounts with the advising student IDs allocated by the seed. It uses existing curriculum courses and represents all five transcript seasons, a passed makeup, an unresolved failure and an unattended course. Other accounts never receive invented history.

Valid legacy rows are copied into `academicResults`. Incomplete metadata is retained and reported for manual correction. Unknown course references block that student's repair rather than dropping mandatory courses. The script refuses production mode and databases other than `test`.

To restore, read the backup with `mongoose.mongo.BSON.EJSON.parse` and explicitly review the affected records before setting each student's four fields to its `before` snapshot. Restoration can overwrite later academic changes, so do not blindly restore an old backup.
