import fetch from 'node-fetch';
const url = 'http://localhost:5174/api/health';
const options = { method: 'GET' };
fetch(url, options).then(res => res.text()).then(text => console.log('Status: 5174/api/health -> ' + text)).catch(e => console.error('Error:', e));