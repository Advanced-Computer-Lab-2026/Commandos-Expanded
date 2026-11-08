const fs = require('fs');

// Read the file
let content = fs.readFileSync('C:\\projects\\acl_project\\Commandos-Expanded\\client\\src\\components\\coordinator\\CoordinatorLayout.jsx', 'utf8');

// Remove duplicate "Advising students" NavLink (the second occurrence)
// We'll replace the duplicate occurrence with empty string
// The duplicate has the same comment and NavLink as the first, so we need to be careful

// First, let's remove the <br /> tag if it exists (already done earlier)
content = content.replace('<br />', '');

// Remove duplicate "Advising students" - the second occurrence
// Pattern matches: comment + NavLink to advising-students
const duplicateAdvisingRegex = `{/* Yassin Sprint 1 - Req 53 / 58 / 61 */}\n              <NavLink to=\"/advisor/advising-students\">\n                <Users size={19} />\n                Advising students\n              </NavLink>`;
const regex1 = new RegExp(duplicateAdvisingRegex, 'g');

// We need to remove only the second occurrence. Strategy: 
// Replace all occurrences, then re-add the first one
const matches = content.match(new RegExp(duplicateAdvisingRegex, 'g'));
let firstOccurrence = null;
if (matches && matches.length > 0) {
    firstOccurrence = matches[0];
}

// Remove all occurrences
content = content.replace(new RegExp(duplicateAdvisingRegex, 'g'), '');

// Add back the first occurrence if it was removed
if (firstOccurrence) {
    content = content + firstOccurrence;
}

// Remove duplicate Graduation Plan Review for Advisor
const duplicateGradRegex = `{/* Graduation Plan Review - Advisor: own submitted plans and private drafts */}\n              <NavLink to=\"/advisor/graduation-plans\">\n                <GraduationCap size={19} />\n                Graduation Plan Review\n              </NavLink>`;
const regex2 = new RegExp(duplicateGradRegex, 'g');

const gradMatches = content.match(new RegExp(duplicateGradRegex, 'g'));
let firstGrad = null;
if (gradMatches && gradMatches.length > 0) {
    firstGrad = gradMatches[0];
}

content = content.replace(new RegExp(duplicateGradRegex, 'g'), '');

if (firstGrad) {
    content = content + firstGrad;
}

// Write back
fs.writeFileSync('C:\\projects\\acl_project\\Commandos-Expanded\\client\\src\\components\\coordinator\\CoordinatorLayout.jsx', content);
console.log('Fixed!');