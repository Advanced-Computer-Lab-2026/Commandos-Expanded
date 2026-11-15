export function duplicateTermValues(term) {
  const shift = value => {
    const date = new Date(value), month = date.getUTCMonth();
    date.setUTCFullYear(date.getUTCFullYear() + 1);
    // February 29 becomes February 28 in a non-leap year.
    if (date.getUTCMonth() !== month) date.setUTCDate(0);
    return date.toISOString();
  };
  return {
    name: /\b\d{4}\b/.test(term.name) ? term.name.replace(/\b\d{4}\b/g, year => String(Number(year) + 1)) : `${term.name} (copy)`,
    academicYear: term.academicYear.split('/').map(year => Number(year) + 1).join('/'), season: term.season,
    ...Object.fromEntries(['termStartDate', 'termEndDate', 'teachingStartDate', 'teachingEndDate', 'advisingDeadline', 'normalStudentSwapDeadline'].map(key => [key, shift(term[key])])),
  };
}
