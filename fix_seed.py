import re
with open('server/scripts/seed.js', 'r') as f:
    content = f.read()
old = "new URL(process.env.MONGO_URI).pathname.replace(/^\\//,'')"
new = """// Extract database name from MongoDB URI (e.g. mongodb://user:pass@host:port/dbname)
# MongoDB URIs are not valid HTTP URLs, so use regex fallback instead of new URL()
const mongoUri = process.env.MONGO_URI || ''
const dbNameMatch = mongoUri.match(/mongodb:\\/\\/[^\\/]+\\/([^?#]+)/i)
const databaseInUri = dbNameMatch ? dbNameMatch[1] : ''
if (!databaseInUri) throw new Error('Could not extract database name from MONGO_URI')"""
if old in content:
    content = content.replace(old, new)
    with open('server/scripts/seed.js', 'w') as f:
        f.write(content)
    print('Replacement done')
else:
    print('Old text not found')