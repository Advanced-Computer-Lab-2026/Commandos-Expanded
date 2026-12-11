export function projectAcademicFuture(context, edits = {}) {
  const { courses, terms, passedKeys } = context;
  const coursesByKey = new Map(courses.map(course => [course.key, course]));
  const required = new Set(courses.filter(course => course.required).map(course => course.key));
  for (const key of required) {
    for (const prerequisite of coursesByKey.get(key).prerequisiteKeys) {
      if (coursesByKey.has(prerequisite)) required.add(prerequisite);
    }
  }
  const remaining = new Set(courses.filter(course => required.has(course.key) || course.registered
    || ['take', 'postpone'].includes(edits[course.key]?.mode)).map(course => course.key));
  const priority = new Map();
  for (const course of courses) {
    if (!remaining.has(course.key) || edits[course.key]?.mode === 'drop') continue;
    for (const key of course.prerequisiteKeys) priority.set(key, (priority.get(key) || 0) + 1);
  }
  const ordered = [...courses].sort((a, b) => Number(required.has(b.key)) - Number(required.has(a.key))
    || (priority.get(b.key) || 0) - (priority.get(a.key) || 0)
    || (a.recommendedSemester ?? Infinity) - (b.recommendedSemester ?? Infinity)
    || a.code.localeCompare(b.code));
  const satisfied = new Set(passedKeys);
  const reasons = new Map();

  const timeline = terms.map((term, index) => {
    let credits = 0;
    const placed = [];
    const candidates = ordered.filter(course => {
      if (!remaining.has(course.key)) return false;
      const edit = edits[course.key];
      if (edit?.mode === 'drop') return false;
      if (edit?.mode === 'take') return edit.termIndex === index;
      if (edit?.mode === 'postpone' && index < edit.termIndex) return false;
      return index === 0 ? course.registered : Boolean(course.availableTerms[term.key]);
    });
    // Specific requests get first use of a term's credit budget. Everything else can roll forward.
    candidates.sort((a, b) => Number(edits[b.key]?.mode === 'take') - Number(edits[a.key]?.mode === 'take'));

    for (const course of candidates) {
      const source = index === 0 && course.registered ? 'Registered' : course.availableTerms[term.key];
      const hours = source === 'Registered' ? course.registeredCreditHours : course.creditHours;
      const missing = course.prerequisiteKeys.filter(key => !satisfied.has(key));
      let reason;
      if (!source) reason = 'No eligible offering in the selected term.';
      else if (!Number.isFinite(hours) || hours < 0) reason = 'Credit hours are missing or invalid.';
      else if (source !== 'Registered' && missing.length) {
        reason = `Complete ${missing.map(key => coursesByKey.get(key)?.code ?? key).join(', ')} in an earlier term.`;
      } else if (source !== 'Registered' && credits + hours > term.creditLimit + 1e-9) {
        reason = 'The course would exceed the term credit limit.';
      }
      if (reason) {
        reasons.set(course.key, reason);
        continue;
      }
      placed.push({ ...course, hours, source });
      credits += hours;
      remaining.delete(course.key);
    }

    // Courses completed together cannot satisfy each other's prerequisites.
    for (const course of placed) satisfied.add(course.key);
    return { ...term, courses: placed, credits };
  });

  const unplaced = ordered.filter(course => remaining.has(course.key) && (required.has(course.key) || edits[course.key]?.mode !== 'drop'))
    .map(course => ({ ...course, required: required.has(course.key),
      reason: edits[course.key]?.mode === 'drop' ? 'Dropped from this scenario. It is still required for graduation.'
        : reasons.get(course.key) ?? 'No eligible offering in the remaining projection window.',
    }));
  const requiredUnplaced = unplaced.filter(course => course.required).length;
  const graduationTermIndex = context.graduationUnavailableReason || requiredUnplaced ? -1
    : timeline.findLastIndex(term => term.courses.some(course => required.has(course.key)));
  return { timeline, unplaced, requiredUnplaced, graduationTermIndex };
}
