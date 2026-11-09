const http = require('http');
http.get('http://localhost:5174/api/health', (res) => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => console.log('Status:', res.statusCode, 'Data:', data));
}).on('error', e => console.error('Error:', e));