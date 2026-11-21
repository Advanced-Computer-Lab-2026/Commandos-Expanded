// Split records without breaking quoted descriptions containing commas/newlines.
export function csvRecords(text) {
  const records = [];
  let quoted = false;
  let start = text.charCodeAt(0) === 0xFEFF ? 1 : 0;
  for (let index = start; index < text.length; index++) {
    if (text[index] === '"') {
      if (quoted && text[index + 1] === '"') index++;
      else quoted = !quoted;
    } else if (!quoted && (text[index] === '\r' || text[index] === '\n')) {
      if (index > start) records.push(text.slice(start, index));
      if (text[index] === '\r' && text[index + 1] === '\n') index++;
      start = index + 1;
    }
  }
  if (start < text.length) records.push(text.slice(start));
  return records;
}

export function mergeCsvExports(texts) {
  const [first, ...others] = texts.map(csvRecords);
  const rows = [...first.slice(1), ...others.flatMap(records => records.slice(1))];
  const dateIndex = csvFields(first[0]).indexOf('Action Date (UTC)');
  if (dateIndex >= 0) rows.sort((a, b) => new Date(csvFields(b)[dateIndex]) - new Date(csvFields(a)[dateIndex]));
  return `\uFEFF${[first[0], ...rows].join('\r\n')}\r\n`;
}

function csvFields(record) {
  const values = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < record.length; index++) {
    const character = record[index];
    if (character === '"') {
      if (quoted && record[index + 1] === '"') { field += '"'; index++; }
      else quoted = !quoted;
    } else if (character === ',' && !quoted) { values.push(field); field = ''; }
    else field += character;
  }
  values.push(field);
  return values;
}
