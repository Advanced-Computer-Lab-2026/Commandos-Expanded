import { useMemo, useRef, useState } from 'react';
import { getMyAcademicFuture } from '../../api/studentPortalApi';
import { useResource } from '../../components/admin/adminHooks';
import PageHeader from '../../components/layout/PageHeader';
import PortalState from '../../components/layout/PortalState';
import { projectAcademicFuture } from '../../utils/academicFutureProjection';
import { formatDate } from '../../utils/presentation';
import './academicFutureSimulator.css';

const termLabel = term => `${term.season} ${term.academicYear}`;
const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });
const creditsLabel = credits => `${number.format(credits)} ${credits === 1 ? 'credit' : 'credits'}`;
const endMonths = { Winter: 'January', Spring: 'June', Summer: 'August' };

function GraduationEstimate({ title, projection, context, children }) {
  const term = projection.timeline[projection.graduationTermIndex];
  if (term) {
    const end = term.endDate ? formatDate(term.endDate) : `Around ${endMonths[term.season]} ${term.academicYear.slice(5)}`;
    return <div><h2>{title}</h2><strong>{end}</strong><p>{termLabel(term)} term end</p>{children}</div>;
  }
  const count = projection.requiredUnplaced;
  const reason = context.graduationUnavailableReason
    ?? (count ? `${count} required ${count === 1 ? 'course needs' : 'courses need'} a term.` : null);
  return <div><h2>{title}</h2><strong>{reason ? 'Estimate unavailable' : 'Catalogue requirements complete'}</strong>
    {reason && <p>{reason}</p>}</div>;
}

function TermWorkload({ term, baseline, index, canPostpone, onEdit }) {
  const delta = Number((term.credits - baseline.credits).toFixed(2));
  const loadWidth = term.creditLimit > 0 ? Math.min(100, 100 * term.credits / term.creditLimit) : 0;
  return <section className="future-term" aria-labelledby={`future-term-${index}`}>
    <header>
      <div>
        <h3 id={`future-term-${index}`}>{termLabel(term)}</h3>
        <p>{index === 0 ? 'Current term' : `${term.courses.length} ${term.courses.length === 1 ? 'course' : 'courses'}`}</p>
      </div>
      <div className="future-term-load">
        <strong>{creditsLabel(term.credits)}</strong> <span>of {number.format(term.creditLimit)}</span>
        {delta !== 0 && <p>{delta > 0 ? '+' : '−'}{creditsLabel(Math.abs(delta))} vs. baseline</p>}
      </div>
    </header>
    <div className="future-load-track" aria-hidden="true"><span style={{ width: `${loadWidth}%` }} /></div>
    {term.courses.length ? <ul className="future-course-list">
      {term.courses.map(course => <li key={course.key}>
        <div><strong>{course.code}</strong> {course.name}<small>{creditsLabel(course.hours)} · {course.source}</small></div>
        <div className="future-course-actions">
          <button type="button" className="portal-text-action" aria-label={`Postpone ${course.code}`}
            disabled={!canPostpone(course, index)}
            onClick={() => onEdit(course.key, { mode: 'postpone', termIndex: index + 1 })}>Postpone</button>
          <button type="button" className="portal-text-action" aria-label={`Drop ${course.code}`}
            onClick={() => onEdit(course.key, { mode: 'drop' })}>Drop</button>
        </div>
      </li>)}
    </ul> : <p className="future-empty-term">No courses planned.</p>}
  </section>;
}

function Simulator({ context }) {
  const [edits, setEdits] = useState({});
  const [courseKey, setCourseKey] = useState('');
  const [termIndex, setTermIndex] = useState('');
  const picker = useRef(null);
  const { terms, courses } = context;
  const baseline = useMemo(() => projectAcademicFuture(context), [context]);
  const changed = Object.keys(edits).length > 0;
  const scenario = changed ? projectAcademicFuture(context, edits) : baseline;
  const selected = courses.find(course => course.key === courseKey);
  const choices = selected ? terms.flatMap((term, index) => selected.availableTerms[term.key] ? [{ term, index }] : []) : [];
  const selectedPlacement = scenario.timeline.find(term => term.courses.some(course => course.key === courseKey));
  const selectedIssue = scenario.unplaced.find(course => course.key === courseKey);
  const lastTerm = Math.max(0, baseline.timeline.findLastIndex(term => term.courses.length),
    scenario.timeline.findLastIndex(term => term.courses.length));
  const graduationChange = baseline.graduationTermIndex >= 0 && scenario.graduationTermIndex >= 0
    ? scenario.graduationTermIndex - baseline.graduationTermIndex : null;

  function selectCourse(key) {
    setCourseKey(key);
    setTermIndex('');
  }
  function editCourse(key, edit) {
    setEdits(previous => ({ ...previous, [key]: edit }));
    selectCourse(key);
    picker.current?.focus();
  }
  function restoreCourse(key) {
    setEdits(previous => {
      const next = { ...previous };
      delete next[key];
      return next;
    });
  }
  function canPostpone(course, index) {
    return terms.slice(index + 1).some(later => course.availableTerms[later.key]);
  }

  return <div className="future-simulator">
    <section className="future-estimates" aria-label="Graduation estimates" aria-live="polite">
      <GraduationEstimate title="Baseline graduation" projection={baseline} context={context} />
      <GraduationEstimate title="Expected graduation in this scenario" projection={scenario} context={context}>
        {changed && graduationChange !== null && <p className="future-estimate-change">{graduationChange === 0
          ? 'Same term as the baseline'
          : `${Math.abs(graduationChange)} ${Math.abs(graduationChange) === 1 ? 'term' : 'terms'} ${graduationChange > 0 ? 'later' : 'earlier'} than the baseline`}</p>}
      </GraduationEstimate>
    </section>
    <section className="future-editor" aria-labelledby="future-edit-heading">
      <div className="future-section-heading">
        <div><h2 id="future-edit-heading">Edit your scenario</h2>
          <p>Choose a term to take a course, or postpone and drop courses in the timeline.</p></div>
        <button type="button" className="secondary" disabled={!changed} onClick={() => { setEdits({}); setTermIndex(''); }}>Reset scenario</button>
      </div>
      <form className="future-course-picker" onSubmit={event => {
        event.preventDefault();
        if (selected && termIndex !== '') editCourse(selected.key, { mode: 'take', termIndex: Number(termIndex) });
      }}>
        <label>Course<select ref={picker} value={courseKey} onChange={event => selectCourse(event.target.value)}>
          <option value="">Choose a course</option>
          {courses.map(course => <option key={course.key} value={course.key}>{course.code} · {course.name}</option>)}
        </select></label>
        <label>Term<select value={termIndex} onChange={event => setTermIndex(event.target.value)} disabled={!choices.length}>
          <option value="">Choose a term</option>
          {choices.map(({ term, index }) => <option key={term.key} value={index}>{termLabel(term)} · {selected.availableTerms[term.key]}</option>)}
        </select></label>
        <button type="submit" className="primary" disabled={!selected || termIndex === ''}>Take in this term</button>
      </form>
      {selected && <p className="future-selection" role="status">
        {selectedPlacement ? `Planned for ${termLabel(selectedPlacement)}.` : selectedIssue?.reason
          || (edits[courseKey]?.mode === 'drop' ? 'Dropped from this scenario.' : 'This course is outside the current plan.')}
        {!choices.length && ' No future offering in this projection.'}
      </p>}
      {changed && <ul className="future-edits" aria-label="Scenario changes">
        {courses.filter(course => edits[course.key]).map(course => {
          const edit = edits[course.key];
          const description = edit.mode === 'drop' ? 'Dropped' : edit.mode === 'postpone'
            ? `Postponed until ${termLabel(terms[edit.termIndex])} or later` : `Take in ${termLabel(terms[edit.termIndex])}`;
          return <li key={course.key}><strong>{course.code}</strong> · {description}
            <button type="button" className="portal-text-action" aria-label={`Undo change to ${course.code}`}
              onClick={() => { restoreCourse(course.key); picker.current?.focus(); }}>Undo</button></li>;
        })}
      </ul>}
    </section>
    {!!scenario.unplaced.length && <section className="future-unplaced" aria-labelledby="future-unplaced-heading">
      <h2 id="future-unplaced-heading">Courses without a term</h2>
      <ul>{scenario.unplaced.map(course => <li key={course.key}><strong>{course.code}</strong> {course.name} · {course.reason}</li>)}</ul>
    </section>}
    <section aria-labelledby="future-timeline-heading">
      <div className="future-section-heading future-timeline-heading"><div><h2 id="future-timeline-heading">Semester workload</h2>
        <p>Credits are compared with the baseline for each term.</p></div></div>
      <div className="future-timeline">{scenario.timeline.slice(0, lastTerm + 1).map((term, index) => <TermWorkload key={term.key}
        term={term} baseline={baseline.timeline[index]} index={index} onEdit={editCourse} canPostpone={canPostpone} />)}</div>
      <details className="future-assumptions">
        <summary>How the estimate is calculated</summary>
        <p>The baseline uses your passed courses, visible registrations and remaining core and humanities courses. It assumes you pass each planned course. The estimate uses the end of the last required term and covers up to six academic years.</p>
        <p>Future terms use projected credit limits based on semester progression and current academic standing. Courses marked Projected use the catalogue’s offering season. Courses marked Published have an offering for your major. The estimate covers catalogue coursework, while elective quotas, exit exams and other graduation requirements depend on your degree audit.</p>
      </details>
    </section>
  </div>;
}

export default function AcademicFutureSimulatorPage() {
  const { data, error, loading, reload } = useResource(getMyAcademicFuture);

  return <div className="academic-future-page">
    <PageHeader title="Academic Future Simulator" description="Try course changes and compare your semester workload and expected graduation. Edits apply only to this scenario." />
    {loading && <PortalState tone="loading" title="Loading your academic record" />}
    {error && <PortalState tone="error" title="Academic simulator unavailable" description={error} actionLabel="Retry" onAction={reload} />}
    {data && <Simulator context={data} />}
  </div>;
}
