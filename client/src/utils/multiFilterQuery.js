// Preserve scalar-only API contracts. OR values within one filter, intersect
// different filters, then paginate the complete result (never only one page).
export async function queryWithMultiFilters(load, params = {}, signal, compare) {
  const normalized = Object.fromEntries(Object.entries(params).flatMap(([key, value]) => {
    if (!Array.isArray(value)) return [[key, value]];
    const values = [...new Set(value.filter(item => item !== '' && item != null))];
    return values.length ? [[key, values.length === 1 ? values[0] : values]] : [];
  }));
  const multiple = Object.entries(normalized).filter(([, value]) => Array.isArray(value));
  if (!multiple.length) return load(normalized, signal);
  const base = Object.fromEntries(Object.entries(normalized).filter(([, value]) => !Array.isArray(value)));
  const page = Math.max(1, Number(params.page) || 1);
  const identity = item => String(item._id || item.id);
  let template;
  let common;
  const allGroups = new Map();
  for (const [key, values] of multiple) {
    const union = new Map();
    for (const value of values) {
      signal?.throwIfAborted();
      let currentPage = 1;
      let result;
      do {
        signal?.throwIfAborted();
        result = await load({ ...base, [key]: value, page: currentPage }, signal);
        template ??= result;
        for (const group of result.groups || []) allGroups.set(group.key, group);
        for (const item of result.items) union.set(identity(item), item);
        currentPage++;
      } while ((currentPage - 1) * result.limit < result.total);
    }
    common = common ? new Map([...common].filter(([id]) => union.has(id))) : union;
    if (!common.size) break;
  }
  const items = [...common.values()];
  if (compare) items.sort(compare);
  const limit = template.limit;
  const groups = template.groups ? [...allGroups.values()].map(group => ({ ...group, count: items.filter(item => item.groupKeys?.includes(group.key)).length })).filter(group => group.count > 0) : undefined;
  return { ...template, ...(groups ? { groups } : {}), items: items.slice((page - 1) * limit, page * limit), total: items.length, page, limit };
}

export const byName = (a, b) => a.fullName.localeCompare(b.fullName) || String(a._id || a.id).localeCompare(String(b._id || b.id));
export const byNewest = key => (a, b) => new Date(b[key]) - new Date(a[key]) || String(b._id || b.id).localeCompare(String(a._id || a.id));
