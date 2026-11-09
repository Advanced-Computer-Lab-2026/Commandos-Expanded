# Curriculum-based test data

`populateTestData.js` populates the configured Atlas `test` database using existing users. It never creates, updates or deletes User documents and verifies their full BSON content before and after applying changes. The regular Users-only seed remains separate.

The course source is `curriculum-source.json`, extracted from the **MET and DMET Curriculum** sheet in the supplied **CSEN 704 University Scheduling System Requirements.xlsx**. It contains 65 unique courses with actual codes. Nine elective/seminar placeholder rows with `xxxx` codes are skipped. Duplicate DMET 502 rows are combined, preserving DMET semester 5 and CS semester 7 eligibility. Its total hours use the six component hours, correcting the source row's zero total. English/German course hours are taken from their text values. Winter/Spring offering seasons are inferred from semester parity; language courses may be offered in both seasons.

The script creates terms, published offerings and templates, student schedules, advising preferences, pending and reviewed requests, graduation plans, cancelled financial charges, in-app notifications and activity logs. Random room numbers, instructors, preferences and plan selections provide varied test values. References, hours, clashes and capacities are validated before writes. No emails are sent. Financial examples do not change wallets. Completed/failed academic results are stored inside Users and therefore remain unchanged.

From `server`, preview without changing the database:

```powershell
node scripts/populateTestData.js
```

Apply with a backup path outside the repository:

```powershell
node scripts/populateTestData.js --apply --backup=C:/path/to/non-user-backup.ejson
```

Non-curriculum courses and non-user records referencing them are removed in the same transaction. Existing matching course IDs are preserved. If Users reference any course to be removed, the script stops. Other existing non-user records are retained. Generated records use stable IDs, so subsequent runs update those samples rather than duplicating them. Repeating population randomizes samples again; the initial current term is designated automatically.
