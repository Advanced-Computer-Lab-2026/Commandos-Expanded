const fs = require('fs');
const src = fs.readFileSync('src/pages/admin/CourseOfferingsPage.jsx', 'utf8');
const lines = src.split('\n');
let inJsx = false;
let count = 0;
for (let i = 200; i < lines.length; i++) {
  const line = lines[i];
  if (line.includes('return (') && !inJsx) { inJsx = true; }
  if (inJsx) {
    console.log((i+1) + '|' + line);
    count++;
    if (count > 150) break;
  }
}
