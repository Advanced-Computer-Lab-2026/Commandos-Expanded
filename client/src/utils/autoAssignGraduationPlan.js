const keyOf = term => `${term.academicYear}:${term.termSeason}`;

// Build a preview only. Saving and submitting still use the server validator.
export function autoAssignGraduationPlan(context, maxSteps = 50000) {
  const courses = context.remainingCourses;
  const satisfied = new Set(context.satisfiedPrerequisiteCodes);
  const byCode = new Map(courses.map(course => [course.code, course]));
  const domains = new Map(courses.map(course => [course.id, context.terms.flatMap((term, index) => {
    if (!Number.isFinite(course.creditHours) || course.creditHours < 0) return [];
    const regular = course.availableTerms?.includes(keyOf(term))
      && (course.offeringSeason === term.termSeason || course.offeringSeason === 'All'
        || (course.offeringSeason === 'Both' && term.termSeason !== 'Summer'));
    return [ ...(regular && !course.exitExamApproved ? [{ index, isExitExam: false }] : []),
      ...(course.exitExamApproved ? [{ index, isExitExam: true }] : []) ];
  })]));
  // Prerequisites must be placed first, even if the catalogue is sorted by code.
  const ordered = [], visiting = new Set(), visited = new Set();
  function visit(course) {
    if (visited.has(course.id) || visiting.has(course.id)) return;
    visiting.add(course.id);
    for (const code of course.prerequisiteCodes) {
      if (!satisfied.has(code) && byCode.has(code)) visit(byCode.get(code));
    }
    visiting.delete(course.id);
    visited.add(course.id);
    ordered.push(course);
  }
  [...courses].sort((a, b) => domains.get(a.id).length - domains.get(b.id).length || a.code.localeCompare(b.code)).forEach(visit);
  const placed = new Map(), hours = context.terms.map(() => 0);
  let best = new Map(), steps = 0, searchLimited = false;
  function search(position) {
    if (placed.size > best.size) best = new Map(placed);
    if (best.size === courses.length) return true;
    if (position === ordered.length || placed.size + ordered.length - position <= best.size) return false;
    if (++steps > maxSteps) { searchLimited = true; return false; }
    const course = ordered[position];
    for (const option of domains.get(course.id)) {
      if (!option.isExitExam && course.prerequisiteCodes.some(code => !satisfied.has(code)
        && (!placed.has(byCode.get(code)?.id) || placed.get(byCode.get(code)?.id).index >= option.index))) continue;
      const load = option.isExitExam ? 0 : course.creditHours;
      if (hours[option.index] + load > context.terms[option.index].creditHourLimit) continue;
      placed.set(course.id, option);
      hours[option.index] += load;
      const complete = search(position + 1);
      hours[option.index] -= load;
      placed.delete(course.id);
      if (complete) return true;
      if (searchLimited) return false;
    }
    return search(position + 1);
  }
  search(0);
  return {
    termsPlan: context.terms.map((term, index) => ({ academicYear: term.academicYear, termSeason: term.termSeason,
      courses: courses.filter(course => best.get(course.id)?.index === index)
        .map(course => ({ course: course.id, isExitExam: best.get(course.id).isExitExam })) })),
    unassignedCourses: courses.filter(course => !best.has(course.id)),
    searchLimited,
  };
}
