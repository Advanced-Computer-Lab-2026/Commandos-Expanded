export const planTermKey = term => `${term.academicYear}:${term.termSeason}`;
export const plannedCourseId = item => String(item.course?._id ?? item.course);

export function coursePlacementReason(context, termsPlan, course, term) {
  if (!term) return 'No planning term is available.';
  const key = planTermKey(term);
  if (course.exitExamApproved) return 'Covered by an approved exit exam.';
  if (!(course.offeringSeason === term.termSeason || course.offeringSeason === 'All'
    || (course.offeringSeason === 'Both' && term.termSeason !== 'Summer'))) return 'Not offered in this season.';
  if (!course.availableTerms?.includes(key)) return 'No published offering in this term.';
  const placement = termsPlan.find(item => item.courses.some(row => plannedCourseId(row) === course.id));
  if (placement && planTermKey(placement) !== key) return `Already selected for ${placement.termSeason} ${placement.academicYear}.`;
  const termIndex = context.terms.findIndex(item => planTermKey(item) === key);
  const satisfied = new Set(context.satisfiedPrerequisiteCodes || []);
  const byId = new Map(context.remainingCourses.map(item => [item.id, item]));
  for (const previous of context.terms.slice(0, termIndex)) {
    const assignments = termsPlan.find(item => planTermKey(item) === planTermKey(previous))?.courses || [];
    assignments.forEach(item => { const code = byId.get(plannedCourseId(item))?.code; if (code) satisfied.add(code); });
  }
  const missing = (course.prerequisiteCodes || []).filter(code => !satisfied.has(code));
  if (missing.length) return `Prerequisites required in an earlier term: ${missing.join(', ')}.`;
  const assigned = termsPlan.find(item => planTermKey(item) === key)?.courses || [];
  const hours = assigned.filter(item => !item.isExitExam && plannedCourseId(item) !== course.id)
    .reduce((sum, item) => sum + (byId.get(plannedCourseId(item))?.creditHours || 0), 0);
  if (!Number.isFinite(course.creditHours) || hours + course.creditHours > term.creditHourLimit) return 'Term credit-hour limit would be exceeded.';
  return '';
}

export function planPlacementIssues(context, termsPlan) {
  const byId = new Map(context.remainingCourses.map(course => [course.id, course]));
  return termsPlan.flatMap(term => term.courses.flatMap(item => {
    const course = byId.get(plannedCourseId(item));
    if (!course) return ['A selected course is no longer in the remaining courses.'];
    // The server normalizes a prior taught-course selection to the approved exam.
    if (course.exitExamApproved) return [];
    if (item.isExitExam) return [`${course.code}: an exit exam is not approved. Select a valid taught-course placement instead.`];
    const reason = coursePlacementReason(context, termsPlan, course, context.terms.find(row => planTermKey(row) === planTermKey(term)));
    return reason ? [`${course.code}: ${reason}`] : [];
  }));
}

export function unresolvedRejectedExitExams(context, termsPlan) {
  return context.remainingCourses.filter(course => course.exitExamStatus === 'Rejected' && !course.exitExamApproved).flatMap(course => {
    const placement = termsPlan.find(term => term.courses.some(item => plannedCourseId(item) === course.id));
    const entry = placement?.courses.find(item => plannedCourseId(item) === course.id);
    const term = context.terms.find(term => placement && planTermKey(term) === planTermKey(placement));
    if (entry && !entry.isExitExam && !coursePlacementReason(context, termsPlan, course, term)) return [];
    let reason;
    if (entry?.isExitExam) reason = 'The rejected exit exam cannot cover this course. Replace the exam entry with a valid taught-course placement.';
    else if (placement) reason = coursePlacementReason(context, termsPlan, course, term);
    else if (!course.availableTerms?.length) reason = 'No published offering is available in the next three planning terms. An Administrator must make a valid offering available before this course can be placed.';
    else {
      const options = context.terms.filter(term => !coursePlacementReason(context, termsPlan, course, term));
      reason = options.length ? `Not assigned. Select a taught-course placement in ${options.map(term => `${term.termSeason} ${term.academicYear}`).join(' or ')}.`
        : [...new Set(context.terms.filter(term => course.availableTerms.includes(planTermKey(term)))
          .map(term => coursePlacementReason(context, termsPlan, course, term)))].join(' ') || 'No valid taught-course placement is currently available. Check offering seasons, prerequisites and term credit-hour limits.';
    }
    return [{ ...course, placementReason: reason }];
  });
}
