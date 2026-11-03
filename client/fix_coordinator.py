import re

# Read the file
with open('C:\\projects\\acl_project\\Commandos-Expanded\\client\\src\\components\\coordinator\\CoordinatorLayout.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

# Remove duplicate "Advising students" NavLink (the second occurrence)
# The pattern matches the comment + NavLink, but we need to be careful
# to only remove the second occurrence
advising_pattern = r'(\{\/\\* Yassin Sprint 1 - Req 53 / 58 / 61 \\*\\/\}<NavLink to="/advisor/advising-students">\s*<Users size={{19}} />\s*Advising students\s*</NavLink>)'

# Split by the pattern and reassemble keeping only the first occurrence
matches = re.findall(advising_pattern, content)
if len(matches) > 1:
    # Keep only the first occurrence
    content = re.sub(advising_pattern, matches[0], content, count=1)

# Remove duplicate Graduation Plan Review for Advisor
grad_pattern = r'(\{\/\\* Graduation Plan Review - Advisor: own submitted plans and private drafts \\*\\/\}<NavLink to="/advisor/graduation-plans">\s*<GraduationCap size={{19}} />\s*Graduation Plan Review\s*</NavLink>)'
matches = re.findall(grad_pattern, content)
if len(matches) > 1:
    content = re.sub(grad_pattern, matches[0], content, count=1)

# Write back
with open('C:\\projects\\acl_project\\Commandos-Expanded\\client\\src\\components\\coordinator\\CoordinatorLayout.jsx', 'w', encoding='utf-8') as f:
    f.write(content)

print('Fixed!')