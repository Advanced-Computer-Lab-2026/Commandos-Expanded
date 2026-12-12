import { useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronRight, CircleAlert, GraduationCap, Pencil, Plus } from 'lucide-react';
import { getMyAcademicFuture, saveMyAcademicFutureAction } from '../../api/studentPortalApi';
import { useResource } from '../../components/admin/adminHooks';
import Modal from '../../components/admin/Modal';
import PortalState from '../../components/layout/PortalState';
import { academicFutureMoveError, projectAcademicFuture } from '../../utils/academicFutureProjection';
import { formatDate } from '../../utils/presentation';
import './academicFutureSimulator.css';

const termLabel = term => `${term.season} ${term.academicYear}`;
const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });
const creditsLabel = credits => `${number.format(credits)} ${credits === 1 ? 'credit' : 'credits'}`;
const endMonths = { Winter: 'January', Spring: 'June', Summer: 'August' };
const countLabel = count => `${count} ${count === 1 ? 'course' : 'courses'}`;

function graduationEstimate(projection, context) {
  const term = projection.timeline[projection.graduationTermIndex];
  if (term) {
    const date = term.endDate ? formatDate(term.endDate) : `Around ${endMonths[term.season]} ${term.academicYear.slice(5)}`;
    return { date, note: termLabel(term) };
  }
  const count = projection.requiredUnplaced;
  const note = context.graduationUnavailableReason ?? (count ? `${countLabel(count)} still required` : '');
  return { date: note ? 'Estimate unavailable' : 'Catalogue requirements complete', note };
}

function GraduationSummary({ baseline, scenario, context, changed }) {
  const estimate = graduationEstimate(scenario, context);
  const original = graduationEstimate(baseline, context);
  const change = baseline.graduationTermIndex >= 0 && scenario.graduationTermIndex >= 0
    ? scenario.graduationTermIndex - baseline.graduationTermIndex : null;
  const shift = change === 0 ? 'Same term' : change
    ? `${Math.abs(change)} ${Math.abs(change) === 1 ? 'term' : 'terms'} ${change > 0 ? 'later' : 'earlier'}` : '';
  return <section className="future-graduation" aria-label="Graduation estimate" aria-live="polite">
    <span className="future-graduation-icon"><GraduationCap size={22} aria-hidden="true" /></span>
    <div className="future-graduation-value">
      <h2>Estimated graduation</h2>
      <div><strong>{estimate.date}</strong>{estimate.note && <span>{estimate.note}</span>}</div>
    </div>
    {changed && <div className="future-baseline">
      <span>Baseline <strong>{original.date}</strong></span>
      {shift && <span className="future-shift">{shift}</span>}
    </div>}
  </section>;
}

function groupTimeline(timeline, baseline, previous = baseline) {
  const lastIndex = Math.max(0, timeline.findLastIndex(term => term.courses.length),
    baseline.findLastIndex(term => term.courses.length), previous.findLastIndex(term => term.courses.length));
  const groups = [];
  for (let index = 0; index <= lastIndex; index++) {
    if (index === 0 || timeline[index].courses.length || baseline[index].courses.length || previous[index].courses.length) {
      groups.push({ index });
    } else if (groups.at(-1)?.emptyTerms) {
      groups.at(-1).emptyTerms.push(index);
    } else {
      groups.push({ index, emptyTerms: [index] });
    }
  }
  return groups;
}

function TermRow({ term, previous, index, active, onSelect }) {
  const delta = previous ? Number((term.credits - previous.credits).toFixed(2)) : 0;
  const fill = term.creditLimit > 0 ? Math.min(100, 100 * term.credits / term.creditLimit) : 0;
  return <button type="button" className="future-term-row" id={`future-term-${index}`} aria-pressed={active} aria-controls="future-term-detail"
    onClick={() => onSelect(index)}>
    <span className="future-term-name"><strong>{termLabel(term)}</strong>{index === 0 && <small>Current term</small>}</span>
    <span className="future-load-track" aria-hidden="true"><span style={{ width: `${fill}%` }} /></span>
    <span className="future-term-credit">
      <span>{number.format(term.credits)} / {number.format(term.creditLimit)}<span className="sr-only"> credits</span></span>
      {delta !== 0 && <small>{delta > 0 ? '+' : '−'}{number.format(Math.abs(delta))} <span className="sr-only">credits from the last action</span></small>}
    </span>
    <ChevronRight size={16} aria-hidden="true" className="future-term-chevron" />
  </button>;
}

function CourseEditor({ courseKey: initialKey, courses, terms, scenario, edits, onApply, onReset, onClose, busy }) {
  const [courseKey, setCourseKey] = useState(initialKey);
  const [termIndex, setTermIndex] = useState('');
  const course = courses.find(item => item.key === courseKey);
  const plannedIndex = scenario.timeline.findIndex(term => term.courses.some(item => item.key === courseKey));
  const choices = course ? terms.flatMap((term, index) => course.availableTerms[term.key] ? [{ term, index }] : []) : [];
  const issue = scenario.unplaced.find(item => item.key === courseKey);
  const scheduled = plannedIndex >= 0;
  const canPostpone = scheduled && choices.some(choice => choice.index > plannedIndex);
  const edited = Boolean(edits[courseKey]);
  const actionLabel = scheduled ? 'Move course' : 'Take course';

  return <Modal title={initialKey ? `Edit ${course.code}` : 'Plan a course'} subtitle={initialKey ? course.name : undefined} onClose={onClose} busy={busy}>
    <form className="future-course-form" onSubmit={event => {
      event.preventDefault();
      if (course && termIndex !== '') onApply(course.key, { mode: 'take', termIndex: Number(termIndex) });
    }}>
      <fieldset className="future-course-fields" disabled={busy}>
        {!initialKey && <label>Course<select data-autofocus value={courseKey} onChange={event => {
          setCourseKey(event.target.value);
          setTermIndex('');
        }}>
          <option value="">Choose a course</option>
          {courses.map(item => <option key={item.key} value={item.key}>{item.code} · {item.name}</option>)}
        </select></label>}
        {course && <>
          {scheduled && <p>Planned for <strong>{termLabel(terms[plannedIndex])}</strong>.</p>}
          {issue && <p>{issue.reason}</p>}
          {choices.length > 0 ? <label>{scheduled ? 'Move to' : 'Take in'}
            <select data-autofocus={initialKey ? '' : undefined} value={termIndex} onChange={event => setTermIndex(event.target.value)}>
              <option value="">Choose a term</option>
              {choices.map(({ term, index }) => <option key={term.key} value={index} disabled={index === plannedIndex}>
                {termLabel(term)} · {course.availableTerms[term.key]}
              </option>)}
            </select>
          </label> : <p>No future offering in this projection.</p>}
          {scheduled && <div className="future-editor-actions">
            {canPostpone && <button className="secondary" type="button" onClick={() => onApply(courseKey, { mode: 'postpone', termIndex: plannedIndex + 1 })}>Postpone</button>}
            <button className="secondary future-drop" type="button" onClick={() => onApply(courseKey, { mode: 'drop' })}>Drop course</button>
          </div>}
          {edited && <button className="portal-text-action future-undo" type="button" onClick={() => onReset(courseKey)}>Undo this change</button>}
        </>}
      </fieldset>
      <footer className="modal-actions">
        <button className="secondary" type="button" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="primary" type="submit" disabled={busy || !course || termIndex === ''}>{busy ? 'Saving…' : actionLabel}</button>
      </footer>
    </form>
  </Modal>;
}

function Simulator({ context }) {
  const [edits, setEdits] = useState(() => context.savedScenario?.edits ?? {});
  const [previousProjection, setPreviousProjection] = useState(() => context.savedScenario?.previousEdits
    ? projectAcademicFuture(context, context.savedScenario.previousEdits) : null);
  const [savedVersion, setSavedVersion] = useState(context.savedScenario?.version ?? 0);
  const [saving, setSaving] = useState(false);
  const [activeTerm, setActiveTerm] = useState(null);
  const [editor, setEditor] = useState(null);
  const [placementError, setPlacementError] = useState(null);
  const [announcement, setAnnouncement] = useState('');
  const timelineHeading = useRef(null);
  const detailHeading = useRef(null);
  const { terms, courses } = context;
  const baseline = useMemo(() => projectAcademicFuture(context), [context]);
  const changes = courses.filter(course => edits[course.key]);
  const changed = changes.length > 0;
  const scenario = changed ? projectAcademicFuture(context, edits) : baseline;
  const timeline = scenario.timeline;
  const groups = groupTimeline(timeline, baseline.timeline, previousProjection?.timeline);
  const firstPlannedTerm = Math.max(0, timeline.findIndex(term => term.courses.length));
  const lastGroup = groups.at(-1);
  const selectedIndex = Math.min(activeTerm ?? firstPlannedTerm, lastGroup.emptyTerms?.at(-1) ?? lastGroup.index);
  const selected = timeline[selectedIndex];

  function selectTerm(index) {
    setActiveTerm(index);
    if (window.matchMedia('(max-width: 1040px)').matches) requestAnimationFrame(() => detailHeading.current?.focus());
  }
  function closeEditor() {
    const opener = editor?.opener;
    setEditor(null);
    requestAnimationFrame(() => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
      else if (document.activeElement === document.body) detailHeading.current?.focus({ preventScroll: true });
    });
  }
  function openEditor(event, key = '') {
    setEditor({ key, opener: event.currentTarget });
  }
  async function saveAction(action) {
    if (saving) return false;
    setSaving(true);
    try {
      const saved = await saveMyAcademicFutureAction({ termKey: terms[0].key, expectedVersion: savedVersion, action });
      setPreviousProjection(saved.previousEdits ? projectAcademicFuture(context, saved.previousEdits) : null);
      setEdits(saved.edits);
      setSavedVersion(saved.version);
      return true;
    } catch (error) {
      setPlacementError(error.response?.data?.message ?? 'Your simulator could not be saved. Please try again. Your plan has not changed.');
      return false;
    } finally {
      setSaving(false);
    }
  }
  async function editCourse(key, edit) {
    const error = academicFutureMoveError(context, scenario, key, edit);
    if (error) {
      setPlacementError(error);
      return;
    }
    if (!await saveAction({ kind: 'edit', courseKey: key, edit })) return;
    const code = courses.find(course => course.key === key).code;
    if (edit.mode === 'drop') setAnnouncement(`${code} dropped from the scenario.`);
    else if (edit.mode === 'postpone') setAnnouncement(`${code} postponed.`);
    else setAnnouncement(`${code} requested for ${termLabel(terms[edit.termIndex])}.`);
    closeEditor();
  }
  async function restoreCourse(key) {
    if (!await saveAction({ kind: 'undo', courseKey: key })) return;
    setAnnouncement(`Change to ${courses.find(course => course.key === key).code} undone.`);
    if (editor) closeEditor();
  }

  function renderTerm(index) {
    return <TermRow key={timeline[index].key} term={timeline[index]} previous={previousProjection?.timeline[index]} index={index}
      active={index === selectedIndex} onSelect={selectTerm} />;
  }

  return <>
    <div className="future-page-header">
      <div><h1>Academic Future Simulator</h1><p>See how course changes affect your workload and when you could graduate.</p></div>
      <button className="primary future-plan-button" type="button" onClick={openEditor} disabled={saving}><Plus size={17} aria-hidden="true" />Plan a course</button>
    </div>
    <GraduationSummary baseline={baseline} scenario={scenario} context={context} changed={changed} />
    <p className="sr-only" role="status">{announcement}</p>

    {(changed || scenario.unplaced.length > 0) && <div className="future-scenario-tools">
      {!!scenario.unplaced.length && <details className="future-disclosure future-issues">
        <summary><CircleAlert size={16} aria-hidden="true" />{countLabel(scenario.unplaced.length)} without a term<ChevronDown size={15} aria-hidden="true" /></summary>
        <ul className="future-review-list">{scenario.unplaced.map(course => <li key={course.key}>
          <div><strong>{course.code}</strong> {course.name}<p>{course.reason}</p></div>
          <button className="portal-text-action" type="button" aria-label={`Edit ${course.code}`} onClick={event => openEditor(event, course.key)} disabled={saving}>Edit</button>
        </li>)}</ul>
      </details>}
      {changed && <div className="future-change-tools">
        <details className="future-disclosure">
          <summary>{changes.length} {changes.length === 1 ? 'change' : 'changes'}<ChevronDown size={15} aria-hidden="true" /></summary>
          <ul className="future-review-list" aria-label="Scenario changes">{changes.map(course => {
            const edit = edits[course.key];
            const note = edit.mode === 'drop' ? 'Dropped' : edit.mode === 'postpone' ? 'Postponed' : `Take in ${termLabel(terms[edit.termIndex])}`;
            return <li key={course.key}><span><strong>{course.code}</strong> · {note}</span>
              <button className="portal-text-action" type="button" aria-label={`Undo change to ${course.code}`} disabled={saving} onClick={event => {
                const disclosure = event.currentTarget.closest('details');
                (changes.length > 1 ? disclosure.querySelector('summary') : timelineHeading.current)?.focus({ preventScroll: true });
                restoreCourse(course.key);
              }}>Undo</button></li>;
          })}</ul>
        </details>
        <button className="portal-text-action future-reset" type="button" disabled={saving} onClick={async () => {
          if (!await saveAction({ kind: 'reset' })) return;
          setAnnouncement('Scenario reset to the baseline.');
          timelineHeading.current?.focus({ preventScroll: true });
        }}>Reset scenario</button>
      </div>}
    </div>}

    <div className="future-workspace">
      <section className="future-timeline" aria-labelledby="future-timeline-heading">
        <header className="future-timeline-header">
          <h2 id="future-timeline-heading" ref={timelineHeading} tabIndex={-1}>Semester timeline</h2>
          <span>Credits{previousProjection && ' · last action'}</span>
        </header>
        {groups.map(({ index, emptyTerms }) => emptyTerms ? <details className="future-gap future-disclosure" key={timeline[index].key}>
          <summary><ChevronDown size={15} aria-hidden="true" />
            {emptyTerms.length === 1 ? `${termLabel(timeline[index])} · No courses` : `${emptyTerms.length} terms without courses`}
          </summary>
          <div>{emptyTerms.map(renderTerm)}</div>
        </details> : renderTerm(index))}
      </section>

      <section className="future-term-detail" id="future-term-detail" aria-labelledby="future-detail-heading">
        <button className="portal-text-action future-back-to-timeline" type="button" onClick={() => {
          const activeRow = document.getElementById(`future-term-${selectedIndex}`);
          (activeRow?.getClientRects().length ? activeRow : timelineHeading.current)?.focus();
        }}>
          <ArrowLeft size={15} aria-hidden="true" /> Back to timeline
        </button>
        <header>
          <h2 id="future-detail-heading" ref={detailHeading} tabIndex={-1}>{termLabel(selected)}</h2>
          <p>{countLabel(selected.courses.length)} · {creditsLabel(selected.credits)}</p>
        </header>
        {selected.courses.length ? <ul className="future-course-list">
          {selected.courses.map(course => <li key={course.key}>
            <button type="button" className="future-course-row" aria-label={`Edit ${course.code}, ${course.name}`} disabled={saving}
              onClick={event => openEditor(event, course.key)}>
              <span><strong>{course.name}</strong><small>{course.code} · {creditsLabel(course.hours)} · {course.source}</small></span>
              <Pencil size={15} aria-hidden="true" />
            </button>
          </li>)}
        </ul> : <p className="future-empty-term">No courses planned for this term.</p>}
      </section>
    </div>

    <details className="future-assumptions future-disclosure">
      <summary>About this estimate<ChevronDown size={15} aria-hidden="true" /></summary>
      <p>Scenarios are temporary. The starting plan is generated from your passed courses, visible registrations and remaining core and humanities courses. Moving or dropping a course leaves other courses in their original terms. Resolve any prerequisite or credit-limit issues by moving courses manually. The estimate assumes you pass each planned course and uses the end of the last required term, up to six academic years ahead.</p>
      <p>Projected courses follow the catalogue’s offering season. Published courses have an offering for your major. Future credit limits use your semester progression and current academic standing. Elective quotas, exit exams and other graduation requirements depend on your degree audit.</p>
    </details>

    {editor && <CourseEditor courseKey={editor.key} courses={courses} terms={terms} scenario={scenario} edits={edits}
      onApply={editCourse} onReset={restoreCourse} onClose={closeEditor} busy={saving} />}
    {placementError && <Modal title="Course cannot be moved" role="alertdialog" onClose={() => setPlacementError(null)}>
      <div className="future-course-fields"><p data-autofocus tabIndex={-1}>{placementError}</p></div>
    </Modal>}
  </>;
}

export default function AcademicFutureSimulatorPage() {
  const { data, error, loading, reload } = useResource(getMyAcademicFuture);

  return <div className="academic-future-page">
    {!data && <div className="future-page-header"><h1>Academic Future Simulator</h1></div>}
    {loading && <PortalState tone="loading" title="Loading your academic record" />}
    {error && <PortalState tone="error" title="Academic simulator unavailable" description={error} actionLabel="Retry" onAction={reload} />}
    {data && <Simulator context={data} />}
  </div>;
}
