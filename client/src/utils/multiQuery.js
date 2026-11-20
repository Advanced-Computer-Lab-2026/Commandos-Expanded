/** Adapt UI OR selections to endpoints whose contract accepts scalar filters.
 * Keep all server-side scope/search/date constraints, fetch their full paginated
 * result before filtering, then paginate the union. Never filter one page only. */
export async function multiQuery(load, params = {}, selectors = {}) {
  const scalar = { ...params };
  const multiple = [];
  for (const [key, select] of Object.entries(selectors)) {
    if (!Array.isArray(params[key])) continue;
    if (params[key].length > 1) { multiple.push({ values: params[key], select }); delete scalar[key]; }
    else if (params[key].length) scalar[key] = params[key][0];
    else delete scalar[key];
  }
  if (!multiple.length) return load(scalar);
  const first = await load({ ...scalar, page: 1 });
  const records = [...first.items];
  const size = first.limit || scalar.limit || 20;
  for (let page = 2; page <= Math.ceil(first.total / size); page++) {
    const next = await load({ ...scalar, page });
    records.push(...next.items);
  }
  const unique = [...new Map(records.map(item => [item.id || item._id, item])).values()];
  const items = unique.filter(item => multiple.every(({ values, select }) => {
    const selected = select(item, first);
    return Array.isArray(selected) ? selected.some(value => values.includes(value)) : values.includes(selected);
  }));
  const limit = Number(params.limit) || size;
  const page = Math.min(Math.max(1, Number(params.page) || 1), Math.max(1, Math.ceil(items.length / limit)));
  const groups = first.groups?.map(group => ({ ...group, count: items.filter(item => item.groupKeys?.includes(group.key)).length })).filter(group => group.count);
  return { ...first, ...(groups ? { groups } : {}), items: items.slice((page - 1) * limit, page * limit), total: items.length, page, limit };
}

/** Join server-produced CSVs without reparsing quoted multiline records or
 * changing the backend's formula escaping and column contract. */
export async function mergeCsvExports(files) {
  if (files.length === 1) return files[0];
  const contents = await Promise.all(files.map(file => file.text()));
  return new Blob(contents.map((content, index) => (index ? content.replace(/^\uFEFF?[^\r\n]*(?:\r?\n|$)/, '') : content).replace(/\s*$/, '') + '\r\n'), { type: 'text/csv;charset=utf-8' });
}
