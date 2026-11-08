with open('C:\\projects\\acl_project\\Commandos-Expanded\\client\\src\\components\\coordinator\\CoordinatorLayout_new.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

# Remove the duplicate graduation plan review after <br />
lines = content.split('\n')
# Find the <br /> line and the duplicate graduation plan review
new_lines = []
i = 0
while i < len(lines):
    line = lines[i]
    # If we see <br /> followed by the duplicate graduation plan review, skip the duplicate
    if '<br />' in line and i + 1 < len(lines):
        next_line = lines[i + 1]
        if 'Graduation Plan Review - Advisor: own submitted plans and private drafts' in next_line:
            # Skip this <br /> and the graduation plan review, but keep the first one
            # Actually, we want to keep the first graduation plan review and remove the second one
            # Let's look at the structure more carefully
            new_lines.append(line)  # Keep <br />
            i += 1
            # Skip the graduation plan review line
            i += 1  # Skip the comment + navlink
            # Don't add the duplicate
            continue
    new_lines.append(line)
    i += 1

with open('C:\\projects\\acl_project\\Commandos-Expanded\\client\\src\\components\\coordinator\\CoordinatorLayout_new.jsx', 'w', encoding='utf-8') as f:
    f.write('\n'.join(new_lines))
print('Fixed!')