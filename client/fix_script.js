// Fix script for CoordinatorLayout.jsx
const fs = require('fs');
let content = fs.readFileSync('C:\\projects\\acl_project\\Commandos-Expanded\\client\\src\\components\\coordinator\\CoordinatorLayout.jsx', 'utf8');

// Remove duplicate Advising students link (lines 177-181)
content = content.replace(
  `{/* Yassin Sprint 1 - Req 53 / 58 / 61 */}\n              <NavLink to="/advisor/advising-students">\n                <Users size={19} />\n                Advising students\n              </NavLink>\n{/* Yassin Sprint 1 - Req 53 / 58 / 61 */}\n              <NavLink to="/advisor/graduation-plans">\n                <GraduationCap size={19} />\n                Graduation Plan Review\n              </NavLink>\n`,
  `{/* Yassin Sprint 1 - Req 53 / 58 / 61 */}\n              <NavLink to="/advisor/advising-students">\n                <Users size={19} />\n                Advising students\n              </NavLink>\n`
);

// Remove duplicate Graduation Plan Review
content = content.replace(
  `{/* Graduation Plan Review - Advisor: own submitted plans and private drafts */}\n              <NavLink to="/advisor/graduation-plans">\n                <GraduationCap size={19} />\n                Graduation Plan Review\n              </NavLink>\n             `,
  ``
);

fs.writeFileSync('C:\\projects\\acl_project\\Commandos-Expanded\\client\\src\\components\\coordinator\\CoordinatorLayout.jsx', content);
console.log('Fixed!');