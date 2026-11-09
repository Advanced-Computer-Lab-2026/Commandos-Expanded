const keyOf = term => `${term.academicYear}:${term.termSeason}`;

export default function PlanTermAssignmentGrid({ context, termsPlan, onChange, disabled = false }) {
  function assign(courseId, destination, exitExam) {
    const previous = termsPlan.flatMap(term => term.courses).find(item => String(item.course?._id ?? item.course) === courseId);
    const updated = context.terms.map(term => ({ ...term, courses: (termsPlan.find(item => keyOf(item) === keyOf(term))?.courses || [])
      .filter(item => String(item.course?._id ?? item.course) !== courseId) }));
    if (destination !== '') updated[Number(destination)].courses.push({ course: courseId, isExitExam: exitExam ?? previous?.isExitExam ?? false });
    onChange(updated.map(({ academicYear, termSeason, courses }) => ({ academicYear, termSeason, courses })));
  }
  const byId = new Map(context.remainingCourses.map(course => [course.id, course]));
  const obsolete = termsPlan.flatMap(term => term.courses).filter(item => !byId.has(String(item.course?._id ?? item.course)));
  return <fieldset disabled={disabled} style={{ border: 0, padding: 0, minWidth: 0 }}>
    <legend>Assign remaining courses</legend>
    <p className="muted">{context.notice}</p>
    {obsolete.length > 0 && <div role="alert"><p>Some saved courses are no longer remaining courses. Review and remove them before saving.</p>
      <button type="button" className="secondary" onClick={() => onChange(termsPlan.map(term => ({ ...term,
        courses: term.courses.filter(item => byId.has(String(item.course?._id ?? item.course))) })))}>Remove outdated assignments</button></div>}
    {!context.remainingCourses.length ? <p>No remaining courses to assign.</p> : <div className="table-scroll"><table>
      <thead><tr><th scope="col">Course</th><th scope="col">Credits / season</th><th scope="col">Prerequisites</th><th scope="col">Planned term</th><th scope="col">Exit exam</th></tr></thead>
      <tbody>{context.remainingCourses.map(course => {
        const existing = termsPlan.find(term => term.courses.some(item => String(item.course?._id ?? item.course) === course.id));
        const index = existing ? context.terms.findIndex(term => keyOf(term) === keyOf(existing)) : -1;
        const planned = existing?.courses.find(item => String(item.course?._id ?? item.course) === course.id);
        return <tr key={course.id}>
          <td><strong>{course.code}</strong><p>{course.name}</p></td><td>{course.creditHours} / {course.offeringSeason}
            {course.availableTerms?.length === 0 && <p>No published offering in the next three terms.</p>}</td>
          <td>{course.prerequisiteCodes.join(', ') || 'None'}</td>
          <td><select aria-label={`Term for ${course.code}`} value={index < 0 ? '' : String(index)} onChange={event => assign(course.id, event.target.value)}>
            <option value="">Unassigned</option>{context.terms.map((term, i) => <option key={keyOf(term)} value={i}>{term.termSeason} {term.academicYear}</option>)}
          </select></td>
          <td>{course.exitExamApproved ? <label><input type="checkbox" disabled={index < 0} checked={planned?.isExitExam === true}
            onChange={event => assign(course.id, String(index), event.target.checked)} />Use approved exit exam</label> : 'No approval'}</td>
        </tr>;
      })}</tbody>
    </table></div>}
    <div className="info-strip">{context.terms.map(term => {
      const planned = termsPlan.find(item => keyOf(item) === keyOf(term));
      const total = (planned?.courses || []).filter(item => !item.isExitExam).reduce((sum, item) => sum + (byId.get(String(item.course?._id ?? item.course))?.creditHours || 0), 0);
      const examHours = (planned?.courses || []).filter(item => item.isExitExam).reduce((sum, item) => sum + (byId.get(String(item.course?._id ?? item.course))?.creditHours || 0), 0);
      return <p key={keyOf(term)}>{term.termSeason} {term.academicYear}: <strong>{total} / {term.creditHourLimit} taught credit hours</strong>{examHours > 0 && ` | ${examHours} approved exit-exam credits`}</p>;
    })}</div>
  </fieldset>;
}
