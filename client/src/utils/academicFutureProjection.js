export function academicFutureMoveError(context, scenario, courseKey, edit) {
  if (!['take', 'postpone'].includes(edit.mode)) return null;
  const course = context.courses.find(item => item.key === courseKey);
  if (!course) return null;
  const targetIndex = edit.mode === 'take' ? edit.termIndex : context.terms.findIndex((term, index) =>
    index >= edit.termIndex && course.availableTerms[term.key]);
  const target = context.terms[targetIndex];
  if (!target) return null;
  const passed = new Set(context.passedKeys);
  const placement = key => scenario.timeline.findIndex(term => term.courses.some(item => item.key === key));
  const describe = key => {
    const item = context.courses.find(item => item.key === key);
    return item ? `${item.code}${item.name ? ` — ${item.name}` : ''}` : key;
  };
  const missing = course.prerequisiteKeys.filter(key => !passed.has(key)
    && (placement(key) < 0 || placement(key) >= targetIndex));
  if (missing.length) {
    return `${describe(courseKey)} cannot be placed in ${target.season} ${target.academicYear}. Complete ${missing.map(describe).join(', ')} in an earlier term. A course cannot be taken before or in the same term as its prerequisite.`;
  }
  // Moving a prerequisite must not invalidate a course already placed after it.
  const dependents = context.courses.filter(item => item.prerequisiteKeys.includes(courseKey)
    && !passed.has(courseKey) && placement(item.key) >= 0 && placement(item.key) <= targetIndex);
  if (dependents.length) {
    return `${describe(courseKey)} must remain in an earlier term than ${dependents.map(item => describe(item.key)).join(', ')}. Move the dependent course to a later term first. A course cannot be taken before or in the same term as its prerequisite.`;
  }
  const existingCredits = scenario.timeline[targetIndex].courses
    .filter(item => item.key !== courseKey).reduce((total, item) => total + item.hours, 0);
  const courseCredits = targetIndex === 0 && course.registered ? course.registeredCreditHours : course.creditHours;
  const totalCredits = existingCredits + courseCredits;
  if (totalCredits > target.creditLimit + 1e-9) {
    const format = value => new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 }).format(value);
    return `${describe(courseKey)} cannot be placed in ${target.season} ${target.academicYear}. This would bring the term to ${format(totalCredits)} credits, exceeding its allowance of ${format(target.creditLimit)} credits. Only ${format(Math.max(0, target.creditLimit - existingCredits))} credits are available.`;
  }
  return null;
}

export function projectAcademicFuture(context, edits = {}) {
  const { courses, terms, passedKeys } = context;
  const baseline = Object.keys(edits).length ? projectAcademicFuture(context) : null;
  const originalTerms = new Map(baseline?.timeline.flatMap((term, index) =>
    term.courses.map(course => [course.key, index])));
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
      if (edit?.mode === 'postpone') {
        const next = terms.findIndex((candidate, candidateIndex) =>
          candidateIndex >= edit.termIndex && course.availableTerms[candidate.key]);
        return next === index;
      }
      // Generate the opening plan once; scenario edits never refill its gaps.
      if (baseline) return originalTerms.get(course.key) === index;
      return index === 0 ? course.registered : Boolean(course.availableTerms[term.key]);
    });
    // Keep existing placements first. A move cannot displace another course.
    candidates.sort((a, b) => Number(Boolean(edits[a.key])) - Number(Boolean(edits[b.key])));

    for (const course of candidates) {
      const source = index === 0 && course.registered ? 'Registered' : course.availableTerms[term.key];
      const hours = source === 'Registered' ? course.registeredCreditHours : course.creditHours;
      const missing = course.prerequisiteKeys.filter(key => !satisfied.has(key));
      let reason;
      if (!source) reason = 'No eligible offering in the selected term.';
      else if (!Number.isFinite(hours) || hours < 0) reason = 'Credit hours are missing or invalid.';
      else if ((source !== 'Registered' || edits[course.key]) && missing.length) {
        reason = `Complete ${missing.map(key => coursesByKey.get(key)?.code ?? key).join(', ')} in an earlier term.`;
      } else if ((source !== 'Registered' || edits[course.key]) && credits + hours > term.creditLimit + 1e-9) {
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
        : reasons.get(course.key) ?? (baseline
          ? baseline.unplaced.find(item => item.key === course.key)?.reason ?? 'Choose a valid term for this course manually.'
          : 'No eligible offering in the remaining projection window.'),
    }));
  const requiredUnplaced = unplaced.filter(course => course.required).length;
  const graduationTermIndex = context.graduationUnavailableReason || requiredUnplaced ? -1
    : timeline.findLastIndex(term => term.courses.some(course => required.has(course.key)));
  return { timeline, unplaced, requiredUnplaced, graduationTermIndex };
}
