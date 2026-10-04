const xlsx = require('xlsx');
const workbook = xlsx.readFile('University Scheduling System Requirements.xlsx');
for (const sheetName of workbook.SheetNames) {
  console.log(`\n--- Sheet: ${sheetName} ---`);
  const sheet = workbook.Sheets[sheetName];
  const json = xlsx.utils.sheet_to_json(sheet, { header: 1 });
  for (const row of json) {
    console.log(row.join(' | '));
  }
}
