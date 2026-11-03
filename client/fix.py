with open('client/src/components/coordinator/CoordinatorLayout.jsx', 'r') as f:
    content = f.read()
old = 'to=\\\"/advisor/graduation-plans\\\"'
new = 'to=\"/advisor/graduation-plans\"'
content = content.replace(old, new)
with open('client/src/components/coordinator/CoordinatorLayout.jsx', 'w') as f:
    f.write(content)
print('Done')