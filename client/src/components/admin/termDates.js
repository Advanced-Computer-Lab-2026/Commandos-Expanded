export function hasTermEnded(term, now = new Date()) {
  if (!term) return false;
  const end = new Date(term.termEndDate);
  if (!term.termEndDate || !Number.isFinite(end.getTime())) return true;
  end.setUTCHours(23, 59, 59, 999);
  return now > end;
}
