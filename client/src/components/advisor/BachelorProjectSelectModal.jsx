import ClickableTableRow from '../common/ClickableTableRow';
import { cairoDateKey, formatDateTime } from '../../utils/presentation';
import StatusBadge from '../layout/StatusBadge';
import PortalState from '../layout/PortalState';
import PageNumbers from '../common/PageNumbers';
import RequestFilterToolbar from '../layout/RequestFilterToolbar';
import PageHeader from '../layout/PageHeader';
import StudentRecordReturnLink from '../layout/StudentRecordReturnLink';
import './draftScheduleWorkspace.css';
import PortalSelect from '../common/PortalSelect';
import { useEffect, useRef, useState, useCallback, useId } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ChevronDown, ChevronUp, CalendarDays, Layers, MapPin, UserRound } from 'lucide-react';
import { useAuth } from '../../context/authSession';
import ResourceState from '../admin/ResourceState';
import Modal from '../admin/Modal';
import TimetableGrid from '../schedule/TimetableGrid';
import StudentPreferencesPanel from '../advising/StudentPreferencesPanel';
import MandatoryCoursesPanel from '../advising/MandatoryCoursesPanel';
import { getBachelorProjectContext, createOpenDraft, autoFillDraftSchedule, addBachelorProjectToDraft, getDraftCourseSelection, addDraftCourses, getDraftCourseSlots, assignDraftSlots, removeDraftSlot, requestMandatoryRemoval, getMandatoryRemovalRequests, reviewMandatoryRemoval } from '../../api/bachelorProjectApi';
import { removeCourseFromDraft as removeDraftCourse, saveDraftSchedule } from '../../api/scheduleLifecycleApi';
import RemoveCourseFromDraftButton from './RemoveCourseFromDraftButton';
import SaveDraftScheduleButton from './SaveDraftScheduleButton';
import { ScheduleLifecycleControls } from './ProcessScheduleButton';
import DraftValidationErrorsAlert from './DraftValidationErrorsAlert';
import { errorMessage } from '../../api/errorMessage';
import { removeBachelorProjectFromDraft } from '../../api/bachelorProjectApi';
import './mandatoryRemovalRequests.css';
import './scheduleCourseSelection.css';
import { StudentAction } from '../coordinator/StudentActionGroups';

function useBachelorProject(studentId) {
  const [state, setState] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState('');
  const generation = useRef(null);
  useEffect(() => {
    const controller = new AbortController();
    const lifecycle = { active: true, version: 1 };
    generation.current = lifecycle;
    const version = lifecycle.version;
    getBachelorProjectContext(studentId, controller.signal).then(data => {
      if (!controller.signal.aborted && lifecycle.active && lifecycle.version === version) setState({ studentId, data });
    }).catch(failure => {
      if (!controller.signal.aborted && lifecycle.active && lifecycle.version === version) setState({ studentId, error: errorMessage(failure, 'Could not load the draft schedule.') });
    });
    return () => { controller.abort(); lifecycle.active = false; };
  }, [studentId, reloadKey]);
  async function run(action, options = {}) {
    if (busy) return null;
    const lifecycle = generation.current;
    if (!lifecycle?.active) return null;
    const version = ++lifecycle.version;
    setBusy(true); setMutationError('');
    try {
      const data = await action();
      if (!lifecycle.active || lifecycle.version !== version) return null;
      setState({ studentId, data });
      return data;
    } catch (failure) {
      if (lifecycle.active && lifecycle.version === version) {
        const reportError = options.onError || setMutationError;
        reportError(errorMessage(failure, 'Could not save this change.'));
        try {
          const data = await (options.recover ? options.recover() : getBachelorProjectContext(studentId));
          if (lifecycle.active && lifecycle.version === version) setState({ studentId, data });
        } catch { /* Keep the mutation error and the last valid view. */ }
      }
      return null;
    } finally { setBusy(false); }
  }
  const current = state?.studentId === studentId ? state : null;
  const acceptContext = useCallback(data => {
    const lifecycle = generation.current;
    if (lifecycle?.active && data) setState({ studentId, data });
  }, [studentId]);
  return { data: current?.data, loadError: current?.error, busy, error: mutationError, run,
    reload: () => { setMutationError(''); setReloadKey(key => key + 1); }, acceptContext };
}

export function OpenAdvisingScheduleAction({ studentId, grouped = false }) {
  const resource = useBachelorProject(studentId);
  const { user } = useAuth();
  const location = useLocation();
  if (!['Advisor', 'Coordinator'].includes(user.role)) return null;
  if (resource.loadError) return grouped ? <StudentAction title="Retry loading schedule" description={resource.loadError} icon={<CalendarDays aria-hidden="true" />} onClick={resource.reload} /> : <button type="button" className="secondary" onClick={resource.reload} title={resource.loadError}>Retry loading schedule</button>;
  if (!resource.data) return grouped ? <StudentAction title="Loading schedule…" description="Checking the current schedule status." icon={<CalendarDays aria-hidden="true" />} disabled /> : <button type="button" className="secondary" disabled>Loading schedule…</button>;
  const schedule = resource.data.schedule;
  const canEditDraft = resource.data.permissions?.canEditDraft === true;
  const base = user.role === 'Coordinator' ? '/coordinator' : '/advisor';
  const draftPath = `${base}/students/${studentId}/draft`;
  const setupPath = `${draftPath}?step=mandatory`;
  const state = { returnTo: location.pathname };
  if (!schedule) {
    const allowed = canEditDraft && resource.data.availability?.allowed;
    const description = !canEditDraft ? 'Draft schedules are available for advising students.'
      : !resource.data.availability?.allowed ? resource.data.availability?.reason || 'Draft creation is currently unavailable.'
        : 'Select courses, review credit hours, and build the timetable.';
    if (grouped) return <StudentAction title="Create Draft Schedule" description={description} icon={<CalendarDays aria-hidden="true" />}
      primary disabled={!allowed} to={allowed ? setupPath : undefined} state={state} />;
    return allowed ? <Link className="secondary" to={setupPath} state={state}>Create Draft Schedule</Link>
      : <button type="button" className="secondary" disabled title={description}>Create Draft Schedule</button>;
  }
  const openSetup = canEditDraft && ['Draft', 'Reopened'].includes(schedule.status) && Boolean(resource.data.courseSelection);
  const openPath = openSetup ? setupPath : draftPath;
  const label = schedule.status === 'Processed' ? 'Open Processed Schedule'
    : schedule.status === 'Ready for Student Review' ? 'Open Review-Ready Schedule'
      : ['Draft', 'Reopened'].includes(schedule.status) ? 'Open Draft Schedule' : 'Open Schedule';
  if (grouped) return <>
    <StudentAction title={label} description={openSetup ? 'Select courses and build the timetable.' : 'View the timetable and available workflow actions.'} icon={<CalendarDays aria-hidden="true" />} primary to={openPath} state={state} />
    {!openSetup && user.role === 'Coordinator' && <StudentAction title="Select Schedule Courses"
      description="Review courses and credit-hour limits."
      icon={<Layers aria-hidden="true" />} to={`${base}/students/${studentId}?view=courses`} state={state} />}
  </>;
  return <Link className="secondary" to={openPath} state={state}>{label}</Link>;
}

// Course selection has its own view; the separate draft displays the timetable and preferences.
export default function BachelorProjectSelectModal({ studentId, onDraftChanged, initialTab = 'registered' }) {
  const resource = useBachelorProject(studentId);
  const { user } = useAuth();
  const [pickingPhase, setPickingPhase] = useState(null);
  const [notice, setNotice] = useState('');
  const [seasonChoice, setSeasonChoice] = useState(null);
  const [activeTab, setActiveTab] = useState(initialTab);
  const tabId = useId();
  const data = resource.data;
  if (!data) return <ResourceState loading={!resource.loadError} error={resource.loadError} retry={resource.reload} />;
  const registeredProject = data.schedule?.selectedCourses.find(row => row.isBachelorProject);
  const registered = Boolean(registeredProject);
  const season = registeredProject?.bachelorSeason ?? seasonChoice ?? data.selection.season ?? '';
  const draftSeason = data.term?.season;
  const seasonMatchesDraft = season === draftSeason && ['Winter', 'Spring'].includes(season);
  const seasonReason = !season ? 'Choose a season for this registration.'
    : !seasonMatchesDraft ? `The ${season} Bachelor Project season does not match the current ${draftSeason} draft. Choose ${draftSeason} to register it in this draft.` : null;
  const registrationReason = data.projectRegistration?.draftBlockReason || seasonReason;
  const missingEnglish = data.eligibility?.missingEnglish || [];
  const outstandingEarlyCourses = data.eligibility?.outstandingEarlyCourses || [];
  const ineligibilityReasons = [];
  if (missingEnglish.length) ineligibilityReasons.push(`English courses not completed: ${missingEnglish.length} courses.`);
  if (outstandingEarlyCourses.length > 2) {
    ineligibilityReasons.push(`${outstandingEarlyCourses.length} outstanding courses from semesters 1–6.`);
  } else if (!missingEnglish.length && outstandingEarlyCourses.length) {
    ineligibilityReasons.push(`Missing or unattended courses from semesters 1–6.`);
  }
  if (!ineligibilityReasons.length && data.eligibility?.reason) ineligibilityReasons.push(data.eligibility.reason);
  const canManage = data.permissions?.canManageSchedule === true;
  const canEditDraft = data.permissions?.canEditDraft === true;
  const editableDraft = data.schedule && ['Draft', 'Reopened'].includes(data.schedule.status);
  const editable = canEditDraft && editableDraft;
  const canAddProject = editableDraft && !registered && seasonMatchesDraft
    && data.projectRegistration?.draftBlockReason === null;
  async function openCourses(phase = 'mandatory') {
    if (!editable) return;
    const result = await resource.run(() => getDraftCourseSelection(studentId));
    if (result) setPickingPhase(phase);
  }
  async function saveCourses(courseIds, phase) {
    const result = await resource.run(() => addDraftCourses(studentId, data.schedule.version, phase, courseIds), { recover: () => getDraftCourseSelection(studentId) });
    if (result) { setNotice('Selected courses added to registered courses.'); onDraftChanged?.(); }
    return result;
  }
  async function addProject() {
    if (!canAddProject) return;
    setNotice('');
    const result = await resource.run(() => addBachelorProjectToDraft(studentId, data.schedule.version, season));
    if (result) { setSeasonChoice(null); setNotice('Bachelor Project added to registered courses.'); onDraftChanged?.(); }
  }
  async function deselectCourse(courseId) {
    const result = await resource.run(() => removeDraftCourse(studentId, courseId, data.schedule.version));
    if (result) { setNotice('Course deselected. Mandatory courses remain required until restored or removal is approved.'); onDraftChanged?.(); }
    return result;
  }
  async function removeProject() {
    setNotice('');
    const result = await resource.run(() => removeBachelorProjectFromDraft(studentId, data.schedule.version));
    if (result) { setNotice('Bachelor Project removed from registered courses.'); onDraftChanged?.(); }
  }
  async function submitRemoval(body, onError) {
    if (!editable) return null;
    const result = await resource.run(() => requestMandatoryRemoval(studentId, { ...body, expectedVersion: data.schedule.version }), { onError });
    if (result) onDraftChanged?.();
    return result;
  }
  const registeredHours = (data.schedule?.selectedCourses || []).reduce((sum, row) => sum + (row.isBachelorProject ? 0 : Number(row.creditHours || 0)), 0);
  const tabs = [['registered', 'Registered Courses'], ['mandatory', 'Mandatory Courses'], ['other', 'Other Eligible Courses'], ['project', 'Bachelor Project']];
  const budget = data.courseSelection?.budget || (data.schedule ? {
    baseAllowance: data.schedule.allowedCreditHours,
    allowedHours: Math.max(data.schedule.allowedCreditHours, registeredHours + (data.schedule.remainingCreditHours || 0)),
    consumedHours: registeredHours,
  } : null);
  const otherCourses = data.courseSelection?.otherItems || [];
  return <section className="academic-course-planning" aria-label="Draft schedule setup">
    <header className="schedule-selection-heading"><div><h2>Schedule Course Selection</h2>{data.schedule && <StatusBadge>{data.schedule.status}</StatusBadge>}</div></header>
    {!canEditDraft && <PortalState tone="info" compact title="Read-only schedule" description="Your current role can view this schedule." />}
    {!editableDraft && canEditDraft && data.schedule && <PortalState tone="info" compact title="Course selection is locked" description={`Schedule status: ${data.schedule.status}. Open the schedule from the student record to see available actions.`} />}
    {budget ? <CreditHoursSummary budget={budget} consumed={budget.consumedHours} /> : <PortalState tone="info" compact title="Credit hours unavailable" description="A current academic term must be configured." />}
    {notice && <p className="success-message" role="status">{notice}</p>}
    {resource.error && <p className="form-error" role="alert">{resource.error}</p>}
    {!data.availability.allowed && <PortalState tone="info" compact title="Schedule editing is unavailable" description={data.availability.reason} />}
    <div className="schedule-course-tabs" role="tablist" aria-label="Schedule course selection" onKeyDown={event => {
      const index = tabs.findIndex(([key]) => event.target.id === `${tabId}-${key}-tab`);
      if (index < 0) return;
      let next;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      else return;
      event.preventDefault();
      setActiveTab(tabs[next][0]);
      event.currentTarget.querySelectorAll('[role="tab"]')[next].focus();
    }}>
      {tabs.map(([key, label]) => <button type="button" role="tab" key={key} id={`${tabId}-${key}-tab`} aria-controls={`${tabId}-${key}-panel`} aria-selected={activeTab === key} tabIndex={activeTab === key ? 0 : -1} onClick={() => setActiveTab(key)}>{label}</button>)}
    </div>
    <div className="schedule-course-tab-panel" role="tabpanel" id={`${tabId}-registered-panel`} aria-labelledby={`${tabId}-registered-tab`} hidden={activeTab !== 'registered'} tabIndex={0}>
    {data.schedule && <section className="schedule-registered-card"><header className="schedule-selection-heading"><h2>Registered Courses</h2><span className="schedule-hours-badge">{registeredHours} credit hours</span></header><div className="table-scroll"><table>
      <thead><tr>
        <th>Registered course</th>
        <th>Name</th>
        <th>Credit hours</th>
        <th>Type</th>
        <th>Assigned slots</th>
      </tr></thead>
      <tbody>{!data.schedule.selectedCourses.length && <tr><td colSpan={5}>No courses registered yet.</td></tr>}{data.schedule.selectedCourses.map(row => {
        const assignedForCourse = (data.schedule.assignedSlots || []).filter(
          s => String(s.course) === String(row.courseId || row.id) || s.courseCode === row.courseCode
        );
        return <tr key={row.id}>
          <td>{row.isBachelorProject ? 'Project' : row.courseCode}</td>
          <td>{row.courseName}</td>
          <td>{row.isBachelorProject ? '—' : row.creditHours}</td>
          <td>{row.isBachelorProject ? <span className="badge muted">Bachelor Project</span> : row.isMandatory ? <span className="badge muted">Mandatory</span> : <span className="badge success">Elective / Core</span>}</td>
          <td>
            {row.isBachelorProject ? (
              <span className="muted" style={{ fontSize: 12 }}>No weekly slots</span>
            ) : !assignedForCourse.length ? (
              <span className="badge warning" style={{ fontSize: 11 }}>Unassigned</span>
            ) : (
              <div className="schedule-assigned-slots">
                {assignedForCourse.map(s => (
                  <span key={s._id || s.slotId} className="schedule-slot-pill">
                    <strong style={{ textTransform: 'capitalize' }}>{s.componentType}:</strong> {s.day?.slice(0, 3)} {s.startTime} (G{s.groupNumber})
                  </span>
                ))}
              </div>
            )}
          </td>
        </tr>;
      })}</tbody>
    </table></div>
    {data.schedule?.status === 'Processed' && <footer className="schedule-workflow-note">Open the processed schedule and choose Reopen schedule, with a reason, to resume editing while advising is open.</footer>}
    {data.schedule?.status === 'Ready for Student Review' && <footer className="schedule-workflow-note">Open the review-ready schedule to process it after student review and resolution of any pending requests.</footer>}
    </section>}
      {!data.schedule && <PortalState title="No courses registered yet" description="Create a draft from Suggested Actions, then select courses for this student." />}
    </div>
    <div className="schedule-course-tab-panel" role="tabpanel" id={`${tabId}-mandatory-panel`} aria-labelledby={`${tabId}-mandatory-tab`} hidden={activeTab !== 'mandatory'} tabIndex={0}>
      <div className="schedule-selection-card">
        <h2>Mandatory Courses</h2><p>Select failed and unattended courses. They remain mandatory unless an approved removal applies.</p>
        <div className="schedule-selection-buttons"><button type="button" className="secondary" disabled={resource.busy || !data.availability.allowed || !editable} onClick={() => openCourses('mandatory')}>Select mandatory courses</button></div>
      </div>
    <div className="mandatory-sections">
    {user.role === 'Advisor' && canEditDraft && data.schedule && data.courseSelection && <details className="academic-project-options"><summary>Request a mandatory-course removal</summary><MandatoryRemovalForm data={data} busy={resource.busy} onSubmit={submitRemoval} /></details>}
      <MandatoryCoursesPanel studentId={studentId} termId={data.term?.id} />
    </div>
    </div>
    <div className="schedule-course-tab-panel" role="tabpanel" id={`${tabId}-other-panel`} aria-labelledby={`${tabId}-other-tab`} hidden={activeTab !== 'other'} tabIndex={0}>
      <section className="schedule-selection-card">
        <h2>Other Eligible Courses</h2><p>Choose other courses after satisfying mandatory-course requirements and within the permitted credit hours.</p>
        {data.courseSelection && !data.courseSelection.mandatoryComplete && <PortalState tone="info" compact title="Mandatory courses come first" description="Register the remaining mandatory courses or obtain approval for their removal." />}
        <div className="schedule-selection-buttons"><button type="button" className="secondary" disabled={resource.busy || !data.availability.allowed || !editable} onClick={() => openCourses('other')}>Select eligible courses</button></div>
        {!otherCourses.length ? <PortalState compact title="No eligible non-mandatory courses for this term" /> : <div className="table-scroll"><table>
          <thead><tr><th>Course</th><th>Name</th><th>Credit hours</th><th>Status</th></tr></thead>
          <tbody>{otherCourses.map(course => <tr key={course.id}><td>{course.code}</td><td>{course.name}</td><td>{course.creditHours}</td><td>{course.selected ? 'Registered' : course.eligible ? 'Available for selection, subject to credit-hour rules' : course.unavailableReason || 'Unavailable'}</td></tr>)}</tbody>
        </table></div>}
      </section>
    </div>
    <div className="schedule-course-tab-panel" role="tabpanel" id={`${tabId}-project-panel`}
      aria-labelledby={`${tabId}-project-tab`} hidden={activeTab !== 'project'} tabIndex={0}>
    <section className="schedule-selection-card"><header className="schedule-selection-heading"><h2>Bachelor Project</h2><StatusBadge>{registered ? 'Registered' : data.eligibility?.eligible ? 'Eligible' : 'Not eligible'}</StatusBadge></header><div className="schedule-project-body">
      <details className="academic-eligibility-details schedule-project-eligibility-rules"><summary>Bachelor Project eligibility rules</summary>
        <ul><li>The student must have a declared CS or DMET major.</li><li>All English courses, including RPW, must be completed.</li><li>All courses from semesters 1–6 must be completed. An exception allows one or two outstanding failed courses; missing or unattended courses do not qualify for this exception.</li></ul>
      </details>
      <div className="academic-project-controls">
      <label>Bachelor Project season
        <PortalSelect aria-label="Bachelor Project season" value={season}
          disabled={resource.busy || !data.availability.allowed || !editableDraft || registered || !data.eligibility?.eligible}
          onChange={event => setSeasonChoice(event.target.value)}>
          <option value="" disabled>Select a season</option><option value="Winter">Winter</option><option value="Spring">Spring</option>
        </PortalSelect>
      </label>
      <button type="button" className="primary" disabled={resource.busy || !canAddProject} onClick={addProject}>{registered ? 'Bachelor Project Added' : 'Add Bachelor Project'}</button>
      {registered && canManage && <button type="button" className="secondary"
        disabled={resource.busy || !data.availability.allowed || !editable} onClick={removeProject}>Remove Bachelor Project</button>}
      </div>
      {!registered && registrationReason && (data.eligibility?.eligible || registrationReason !== data.eligibility?.reason) &&
        <PortalState tone="info" compact title="Project registration blocked" description={registrationReason} />}
      {data.eligibility?.eligible === false && <PortalState tone="info" compact title="Eligibility requirements outstanding">
        <ul className="schedule-project-reasons">{ineligibilityReasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
        {!!missingEnglish.length && <ul className="schedule-course-badges" aria-label="Outstanding English courses">{missingEnglish.map(code => <li key={code}>{code}</li>)}</ul>}
        {!!outstandingEarlyCourses.length && <ul className="schedule-course-badges" aria-label="Outstanding semester 1–6 courses">{outstandingEarlyCourses.map(code => <li key={code}>{code}</li>)}</ul>}
      </PortalState>}
      <dl className="schedule-project-facts">
        {data.term && <div><dt>Current draft term</dt><dd>{data.term.name}{!data.term.name.toLowerCase().includes(data.term.season.toLowerCase()) && ` · ${data.term.season}`}</dd></div>}
        <div><dt>Companion course limit</dt><dd>2 core courses · 2 humanities</dd></div>
      </dl>
    </div></section>
    </div>
    {pickingPhase && data.courseSelection && <DraftCoursePicker phase={pickingPhase} data={data} busy={resource.busy} error={resource.error} onClose={() => setPickingPhase(null)} onSave={saveCourses} onDeselect={deselectCourse} />}
  </section>;
}

function ScheduleSteps({ current, mandatoryComplete, busy, onChange }) {
  const steps = [['mandatory', 'Mandatory courses & hours'], ['other', 'Non-mandatory courses'], ['schedule', 'Create schedule']];
  return <nav aria-label="Schedule creation steps">
    <ol className="schedule-creation-steps">
      {steps.map(([step, label], index) => {
        const active = step === current;
        const canReturn = step === 'mandatory' || (step === 'other' && current === 'schedule' && mandatoryComplete);
        const content = <><span className="schedule-step-number">{index + 1}</span>{label}</>;
        return <li key={step} aria-current={active ? 'step' : undefined}>
          {canReturn && !active ? <button type="button" disabled={busy} onClick={() => onChange(step)}>{content}</button> : <span>{content}</span>}
        </li>;
      })}
    </ol>
  </nav>;
}

function ScheduleCourseStep({ studentId, data, resource, step, onChange, returnTo, back }) {
  const isOther = step === 'other';
  const { courseSelection, schedule, term } = data;

  async function saveStep(courseIds) {
    let result = data;
    if (!schedule || courseIds.length) {
      result = await resource.run(async () => {
        const context = schedule ? data : await createOpenDraft(studentId);
        return courseIds.length ? addDraftCourses(studentId, context.schedule.version, step, courseIds) : context;
      });
    }
    if (result && (isOther || result.courseSelection?.mandatoryComplete)) onChange(isOther ? 'schedule' : 'other');
    return result;
  }

  return <div className="page-container advising-draft-workspace">
    <PageHeader title="Draft schedule setup" back={back} description={term ? `${data.student.fullName} · ${term.name}` : data.student.fullName} />
    <ScheduleSteps current={step} mandatoryComplete={courseSelection?.mandatoryComplete} busy={resource.busy} onChange={onChange} />
    {!data.availability.allowed && <PortalState tone="info" compact title="Schedule editing is unavailable" description={data.availability.reason} />}
    {courseSelection && <DraftCoursePicker key={step} phase={step} data={data} busy={resource.busy} error={resource.error}
      onSave={saveStep} inline onClose={isOther ? () => onChange('mandatory') : undefined}
      onDeselect={schedule ? courseId => resource.run(() => removeDraftCourse(studentId, courseId, schedule.version)) : undefined} />}
    {!isOther && term && <details className="academic-project-options schedule-step-preferences">
      <summary>Scheduling preferences</summary>
      <StudentPreferencesPanel studentId={studentId} termId={term.id} />
    </details>}
    {isOther && schedule && <Link className="secondary schedule-step-project" to={`${returnTo}?view=courses&tab=project`}>Bachelor Project</Link>}
  </div>;
}

export function AdvisingDraftSchedulePage() {
  const { studentId } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const resource = useBachelorProject(studentId);
  const [expandedCourseId, setExpandedCourseId] = useState(null);
  const [notice, setNotice] = useState('');
  const [workspaceTab, setWorkspaceTab] = useState('schedule');
  const [autoFillWarnings, setAutoFillWarnings] = useState([]);
  const data = resource.data;
  const base = user.role === 'Coordinator' ? '/coordinator' : '/advisor';
  const defaultReturn = base + (user.role === 'Advisor' ? '/advising-students/' : '/students/') + studentId;
  const allowedReturns = [base + '/students/' + studentId, base + '/advising-students/' + studentId];
  const returnTo = allowedReturns.includes(location.state?.returnTo) ? location.state.returnTo : defaultReturn;
  const back = <StudentRecordReturnLink to={returnTo} />;

  if (!data) return <div className="page-container" style={{ padding: 24 }}>{back}<ResourceState loading={!resource.loadError} error={resource.loadError} retry={resource.reload} /></div>;
  const schedule = data.schedule;
  const canManage = data.permissions?.canManageSchedule === true;
  const canEditDraft = data.permissions?.canEditDraft === true;
  const draftSetup = canEditDraft && data.courseSelection && (!schedule || ['Draft', 'Reopened'].includes(schedule.status));
  const mandatoryComplete = data.courseSelection?.mandatoryComplete === true;
  const requestedStep = new URLSearchParams(location.search).get('step');

  function changeStep(step) {
    if (step === 'schedule') setWorkspaceTab('schedule');
    navigate({ pathname: location.pathname, search: `?step=${step}` }, { state: location.state });
  }

  if (draftSetup && (!schedule || requestedStep !== 'schedule')) {
    const step = schedule && requestedStep === 'other' && mandatoryComplete ? 'other' : 'mandatory';
    return <ScheduleCourseStep studentId={studentId} data={data} resource={resource} step={step} onChange={changeStep} returnTo={returnTo} back={back} />;
  }
  if (!data.schedule) return <div className="page-container" style={{ padding: 24 }}>{back}<div className="resource-state">No draft exists for the current term. Create one from the student details page.</div></div>;

  const editable = canEditDraft && ['Draft', 'Reopened'].includes(schedule.status);
  const courseBudget = data.courseSelection?.budget || {
    baseAllowance: schedule.allowedCreditHours,
    approvedExtraHours: Math.max(0, schedule.totalRegisteredHours + (schedule.remainingCreditHours || 0) - schedule.allowedCreditHours),
    allowedHours: Math.max(schedule.allowedCreditHours, schedule.totalRegisteredHours + (schedule.remainingCreditHours || 0)),
    consumedHours: schedule.totalRegisteredHours,
  };

  async function removeCourse(courseId) {
    const result = await resource.run(
      () => removeDraftCourse(studentId, courseId, schedule.version),
      { recover: () => getDraftCourseSelection(studentId) }
    );
    if (result) {
      setNotice('Course deselected. Missing mandatory courses block student review and processing until restored or removal is approved.');
      if (expandedCourseId === courseId) setExpandedCourseId(null);
    }
    return result;
  }

  async function removeSlot(slotId) {
    const result = await resource.run(
      () => removeDraftSlot(studentId, slotId, schedule.version),
      { recover: () => getBachelorProjectContext(studentId) }
    );
    if (result) {
      setNotice('Time slot removed from schedule.');
    }
    return result;
  }

  async function autoFill() {
    setNotice('');
    setAutoFillWarnings([]);
    const result = await resource.run(() => autoFillDraftSchedule(studentId, schedule.version));
    if (result) {
      setNotice(result.autoFill.assignedMeetings
        ? `Auto-fill assigned ${result.autoFill.assignedMeetings} meeting(s). Review the draft before marking it ready.`
        : 'All required meetings are already assigned.');
      setAutoFillWarnings(result.autoFill.warnings);
      setWorkspaceTab('schedule');
      setExpandedCourseId(null);
    }
  }

  return (
    <div className="page-container advising-draft-workspace">
      <PageHeader eyebrow="ACADEMIC SCHEDULE" title="Student academic schedule"
        back={back}
        description={<>{data.student.fullName} · {data.term.name} · <StatusBadge>{schedule.status}</StatusBadge></>}
        actions={editable && <>
          {schedule.status === 'Draft' && <button type="button" className="secondary"
            disabled={resource.busy || !data.availability.allowed || !schedule.selectedCourses.some(course => !course.isBachelorProject)}
            title="Fill missing meetings using scheduling preferences. Existing assigned slots are kept."
            aria-busy={resource.busy} onClick={autoFill}>Auto-fill Schedule</button>}
          <SaveDraftScheduleButton key={schedule.id} studentId={studentId} schedule={schedule}
          busy={resource.busy} disabled={!data.availability.allowed}
          onSave={() => resource.run(() => saveDraftSchedule(studentId, schedule.version))} /></>} />

      {draftSetup && <ScheduleSteps current="schedule" mandatoryComplete={mandatoryComplete} busy={resource.busy} onChange={changeStep} />}
      {!canEditDraft && <PortalState tone="info" compact title="Read-only schedule" description="Your current role can view this schedule." />}
      {canManage && <ScheduleLifecycleControls studentId={studentId} schedule={schedule} busy={resource.busy} availability={data.availability}
        onChanged={resource.reload} onShowValidation={() => {
          setWorkspaceTab('validation');
          document.getElementById('draft-validation-tab')?.focus();
        }} />}
      <div className="draft-workspace-summary">
        <CreditHoursSummary budget={courseBudget} consumed={courseBudget.consumedHours} />
      </div>

      {notice && <p className="success-message" role="status" style={{ margin: '8px 0 16px' }}>{notice}</p>}
      {!!autoFillWarnings.length && <PortalState tone="info" compact title="Review scheduling preferences">
        <ul>{autoFillWarnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
      </PortalState>}
      {resource.error && <p className="form-error" role="alert" style={{ margin: '8px 0 16px' }}>{resource.error}</p>}

      <div className="draft-workspace-tabs" role="tablist" aria-label="Schedule workspace" onKeyDown={event => {
        const tabs = ['schedule', 'courses', 'preferences', 'validation'];
        const index = tabs.findIndex(tab => event.target.id === `draft-${tab}-tab`);
        if (index < 0) return;
        const next = event.key === 'ArrowRight' ? tabs[(index + 1) % tabs.length] : event.key === 'ArrowLeft' ? tabs[(index + tabs.length - 1) % tabs.length]
          : event.key === 'Home' ? 'schedule' : event.key === 'End' ? 'validation' : null;
        if (next) { event.preventDefault(); setWorkspaceTab(next); event.currentTarget.querySelector(`#draft-${next}-tab`).focus(); }
      }}>
        <button id="draft-schedule-tab" type="button" role="tab" aria-selected={workspaceTab === 'schedule'}
          aria-controls="draft-schedule-panel" tabIndex={workspaceTab === 'schedule' ? 0 : -1} onClick={() => setWorkspaceTab('schedule')}>Schedule</button>
        <button id="draft-courses-tab" type="button" role="tab" aria-selected={workspaceTab === 'courses'}
          aria-controls="draft-courses-panel" tabIndex={workspaceTab === 'courses' ? 0 : -1} onClick={() => setWorkspaceTab('courses')}>Courses & slots ({schedule.selectedCourses.length})</button>
        <button id="draft-preferences-tab" type="button" role="tab" aria-selected={workspaceTab === 'preferences'}
          aria-controls="draft-preferences-panel" tabIndex={workspaceTab === 'preferences' ? 0 : -1} onClick={() => setWorkspaceTab('preferences')}>Scheduling Preferences</button>
        <button id="draft-validation-tab" type="button" role="tab" aria-selected={workspaceTab === 'validation'}
          aria-controls="draft-validation-panel" tabIndex={workspaceTab === 'validation' ? 0 : -1} onClick={() => setWorkspaceTab('validation')}>Validation Issues</button>
      </div>
      <section id="draft-schedule-panel" role="tabpanel" aria-labelledby="draft-schedule-tab" hidden={workspaceTab !== 'schedule'}>
          <TimetableGrid
            compact
            slots={schedule.assignedSlots || []}
            showCourseName
            showDaysOff={['Processed', 'Ready for Student Review'].includes(schedule.status)}
            slotActions={editable ? (slot, close) => (
              <>
                <button
                  type="button"
                  className="secondary"
                  style={{ padding: '4px 8px', fontSize: 13 }}
                  onClick={() => {
                    close();
                    const matchingCourse = schedule.selectedCourses.find(
                      c => String(c.courseId || c.id) === String(slot.course) || c.courseCode === slot.courseCode
                    );
                    if (matchingCourse) {
                      setExpandedCourseId(matchingCourse.courseId || matchingCourse.id);
                      setWorkspaceTab('courses');
                      document.getElementById('draft-courses-tab')?.focus();
                    }
                  }}
                >
                  View in Course List
                </button>
                <button
                  type="button"
                  className="secondary danger-text"
                  style={{ padding: '4px 8px', fontSize: 13 }}
                  disabled={resource.busy}
                  onClick={async () => {
                    close();
                    await removeSlot(slot._id || slot.slotId);
                  }}
                >
                  Unassign Slot
                </button>
              </>
            ) : null}
          />
      </section>
      <section id="draft-courses-panel" role="tabpanel" aria-labelledby="draft-courses-tab" hidden={workspaceTab !== 'courses'}>
          <RegisteredCoursesSidebar
            studentId={studentId}
            schedule={schedule}
            editable={editable}
            availability={data.availability}
            busy={resource.busy}
            onRemoveCourse={removeCourse}
            onScheduleUpdated={resource.acceptContext}
            expandedCourseId={expandedCourseId}
            setExpandedCourseId={setExpandedCourseId}
            setGlobalNotice={setNotice}
          />
      </section>

      <section id="draft-preferences-panel" role="tabpanel" aria-labelledby="draft-preferences-tab" hidden={workspaceTab !== 'preferences'}>
        <StudentPreferencesPanel key={studentId + ':' + data.term.id} studentId={studentId} termId={data.term.id} />
      </section>
      <section id="draft-validation-panel" role="tabpanel" aria-labelledby="draft-validation-tab" hidden={workspaceTab !== 'validation'}>
        <DraftValidationErrorsAlert panel studentId={studentId} schedule={schedule} busy={resource.busy} canManageSchedule={canManage} onValidated={resource.reload} />
      </section>


    </div>
  );
}

function RegisteredCoursesSidebar({
  studentId,
  schedule,
  editable,
  availability,
  busy,
  onRemoveCourse,
  onScheduleUpdated,
  expandedCourseId,
  setExpandedCourseId,
  setGlobalNotice,
}) {
  const [slotsCache, setSlotsCache] = useState({});
  const [slotActionBusyId, setSlotActionBusyId] = useState(null);
  const [actionError, setActionError] = useState('');

  const loadSlotsForCourse = useCallback(async (courseId) => {
    if (!courseId) return;
    setSlotsCache(prev => ({
      ...prev,
      [courseId]: { ...(prev[courseId] || {}), loading: true, error: '' }
    }));
    try {
      const data = await getDraftCourseSlots(studentId, courseId);
      setSlotsCache(prev => ({
        ...prev,
        [courseId]: { loading: false, error: '', data }
      }));
    } catch (err) {
      setSlotsCache(prev => ({
        ...prev,
        [courseId]: { loading: false, error: errorMessage(err, 'Failed to load available slots.'), data: null }
      }));
    }
  }, [studentId]);

  useEffect(() => {
    if (expandedCourseId) {
      loadSlotsForCourse(expandedCourseId);
    }
  }, [expandedCourseId, schedule.version, loadSlotsForCourse]);

  async function handleAssignSlot(course, slot) {
    const courseId = course.courseId || course.id;
    const slotId = slot.id || slot.slotId;
    setSlotActionBusyId(slotId);
    setActionError('');
    try {
      const updated = await assignDraftSlots(studentId, courseId, [slotId], schedule.version);
      onScheduleUpdated?.(updated);
      setGlobalNotice?.(`Assigned ${course.courseCode} ${slot.componentType} (Group ${slot.groupNumber}).`);
    } catch (err) {
      setActionError(errorMessage(err, 'Failed to assign slot.'));
      await loadSlotsForCourse(courseId);
    } finally {
      setSlotActionBusyId(null);
    }
  }

  async function handleUnassignSlot(course, slot) {
    const courseId = course.courseId || course.id;
    const slotId = slot.id || slot.slotId;
    setSlotActionBusyId(slotId);
    setActionError('');
    try {
      const assigned = (schedule.assignedSlots || []).find(
        s => String(s.slotId) === String(slotId) || String(s._id) === String(slotId)
      );
      const targetSlotId = assigned?._id || assigned?.slotId || slotId;
      const updated = await removeDraftSlot(studentId, targetSlotId, schedule.version);
      onScheduleUpdated?.(updated);
      setGlobalNotice?.(`Unassigned ${course.courseCode} ${slot.componentType}.`);
    } catch (err) {
      setActionError(errorMessage(err, 'Failed to unassign slot.'));
      await loadSlotsForCourse(courseId);
    } finally {
      setSlotActionBusyId(null);
    }
  }

  async function handleDropCourse(courseId) {
    if (!window.confirm('Remove this course from the draft schedule? Any assigned slots will also be released.')) {
      return;
    }
    const result = await onRemoveCourse(courseId);
    if (result && expandedCourseId === courseId) setExpandedCourseId(null);
    return result;
  }

  return (
    <section className="data-card" aria-label="Draft registered courses" style={{ padding: 18, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 14, borderBottom: '1px solid var(--line)', paddingBottom: 12 }}>
        <div>
          <h2 style={{ fontSize: 18, margin: 0, fontWeight: 700, color: 'var(--ink)' }}>
            Registered Courses ({schedule.selectedCourses.length})
          </h2>
          <small style={{ color: 'var(--sub)' }}>Expand a course to view and manage its lecture, tutorial and lab slots.</small>
        </div>

      </div>

      {actionError && (
        <p className="form-error" role="alert" style={{ marginBottom: 12, padding: '8px 12px' }}>
          {actionError}
        </p>
      )}

      {!schedule.selectedCourses.length ? (
        <div style={{ padding: 24, textAlign: 'center', color: 'var(--sub)' }}>
          <p style={{ margin: '0 0 12px' }}>No courses have been added to this draft schedule.</p>
          <p>Use Select Schedule Courses in the student’s Suggested Actions to register courses.</p>
        </div>
      ) : (
        <div role="region" aria-label="Registered courses and available slots" tabIndex={0}
          style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0,
            paddingRight: 4 }}>
          {schedule.selectedCourses.map(course => {
            const courseKey = course.courseId || course.id;
            const isExpanded = String(expandedCourseId) === String(courseKey);
            const assignedForCourse = (schedule.assignedSlots || []).filter(
              s => String(s.course) === String(courseKey) || s.courseCode === course.courseCode
            );
            const cache = slotsCache[courseKey];

            return (
              <div
                key={course.id || courseKey}
                style={{
                  border: isExpanded ? '1px solid var(--forest)' : '1px solid var(--line)',
                  borderRadius: 8,
                  backgroundColor: 'var(--paper)',
                  boxShadow: isExpanded ? '0 2px 8px rgba(29, 41, 40, 0.08)' : '0 1px 3px rgba(0, 0, 0, 0.05)',
                  transition: 'border-color 150ms ease, box-shadow 150ms ease',
                  // Keep expanded slot content in the page scroll without clipping rows.
                  flex: '0 0 auto',
                  overflow: 'hidden'
                }}
              >
                {/* Course Header Row (Clickable Accordion Header) */}
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={isExpanded}
                  style={{
                    padding: '12px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    cursor: 'pointer',
                    backgroundColor: isExpanded ? 'var(--forest-wash)' : 'var(--canvas)',
                    borderBottom: isExpanded ? '1px solid var(--line-strong)' : 'none',
                    userSelect: 'none'
                  }}
                  onClick={() => {
                    const nextId = isExpanded ? null : courseKey;
                    setExpandedCourseId(nextId);
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      const nextId = isExpanded ? null : courseKey;
                      setExpandedCourseId(nextId);
                    }
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 14, color: 'var(--ink)' }}>
                        {course.isBachelorProject ? 'Bachelor Project' : course.courseCode}
                      </strong>
                      {!course.isBachelorProject && (
                        <span className="badge" style={{ fontSize: 11, background: 'var(--line)', color: 'var(--text)' }}>
                          {course.creditHours} hrs
                        </span>
                      )}
                      {course.isBachelorProject ? (
                        <span className="badge muted" style={{ fontSize: 11 }}>Project</span>
                      ) : course.isMandatory ? (
                        <span className="badge muted" style={{ fontSize: 11 }}>Mandatory</span>
                      ) : (
                        <span className="badge success" style={{ fontSize: 11 }}>Elective</span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--sub)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {course.courseName}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    {course.isBachelorProject ? (
                      <span className="badge muted" style={{ fontSize: 11 }}>No slots</span>
                    ) : assignedForCourse.length === 0 ? (
                      <span className="badge warning" style={{ fontSize: 11 }}>0 assigned</span>
                    ) : (
                      <span className="badge success" style={{ fontSize: 11 }}>
                        {assignedForCourse.length} assigned
                      </span>
                    )}

                    {editable && !course.isBachelorProject && (
                      <RemoveCourseFromDraftButton studentId={studentId} course={course} schedule={schedule}
                        busy={busy || Boolean(slotActionBusyId)} disabled={!availability.allowed}
                        onRemove={handleDropCourse} />
                    )}

                    <span style={{ color: 'var(--sub)', display: 'flex', alignItems: 'center' }}>
                      {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </span>
                  </div>
                </div>

                {/* Expanded Slot Accordion Body */}
                {isExpanded && (
                  <div style={{ padding: 14, backgroundColor: 'var(--paper)' }}>
                    {course.isBachelorProject ? (
                      <p className="muted" style={{ margin: 0, fontSize: 13, fontStyle: 'italic' }}>
                        The bachelor project has no weekly lecture, tutorial or lab slots.
                      </p>
                    ) : cache?.loading && !cache?.data ? (
                      <div style={{ padding: '16px 0', textAlign: 'center', color: 'var(--sub)', fontSize: 13 }}>
                        Loading available slots…
                      </div>
                    ) : cache?.error ? (
                      <div style={{ padding: 8 }}>
                        <p className="form-error" style={{ margin: '0 0 8px', fontSize: 12 }}>{cache.error}</p>
                        <button
                          type="button"
                          className="secondary"
                          style={{ padding: '3px 8px', fontSize: 12 }}
                          onClick={() => loadSlotsForCourse(courseKey)}
                        >
                          Retry
                        </button>
                      </div>
                    ) : !cache?.data?.slots?.length ? (
                      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                        No published slots available for this course in the current term.
                      </p>
                    ) : (
                      <>
                        {cache?.loading && <small role="status" style={{ display: 'block', color: 'var(--sub)', marginBottom: 8 }}>Updating slot availability…</small>}
                        <CourseSlotsAccordionList
                          slots={cache.data.slots}
                          assignedSlots={(schedule.assignedSlots || []).filter(s => String(s.course) === String(course.courseId || course.id) || s.courseCode === course.courseCode)}
                          requiredSlots={cache.data.course.requiredSlots}
                          editable={editable}
                          busy={busy}
                          actionBusySlotId={slotActionBusyId}
                          onAssign={slot => handleAssignSlot(course, slot)}
                          onUnassign={slot => handleUnassignSlot(course, slot)}
                        />
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function CourseSlotsAccordionList({
  slots = [],
  assignedSlots = [],
  requiredSlots = {},
  editable,
  busy,
  actionBusySlotId,
  onAssign,
  onUnassign,
}) {
  const lectureSlots = slots.filter(s => s.componentType === 'lecture');
  const tutorialSlots = slots.filter(s => s.componentType === 'tutorial');
  const labSlots = slots.filter(s => s.componentType === 'lab');

  const groups = [
    { title: 'Lecture Slots', type: 'lecture', items: lectureSlots },
    { title: 'Tutorial Slots', type: 'tutorial', items: tutorialSlots },
    { title: 'Lab Slots', type: 'lab', items: labSlots },
  ].filter(g => g.items.length > 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {groups.map(group => (
        <div key={group.type}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 8,
            paddingBottom: 4,
            borderBottom: '1px solid var(--line)'
          }}>
            <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--sub)', letterSpacing: '.03em' }}>
              {group.title} ({group.items.length})
            </span>
            <span className="muted">{assignedSlots.filter(s => s.componentType === group.type).length} / {requiredSlots[group.type] ?? '—'} required meetings assigned</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {group.items.map(slot => {
              const slotId = slot.id || slot.slotId;
              const isAssigned = slot.isAssigned || assignedSlots.some(
                s => String(s.slotId) === String(slotId) || String(s._id) === String(slotId)
              );
              const isBusy = busy || actionBusySlotId === slotId;
              const isFull = slot.remainingCapacity <= 0;
              const hasClash = Boolean(slot.clash) && !isAssigned;
              const atLimit = assignedSlots.filter(s => s.componentType === group.type).length >= (requiredSlots[group.type] ?? 0);

              return (
                <div
                  key={slotId}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 6,
                    border: isAssigned ? '2px solid var(--forest)' : '1px solid var(--line)',
                    backgroundColor: isAssigned ? 'var(--forest-wash)' : 'var(--paper)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    transition: 'all 120ms ease'
                  }}
                >
                  {/* Top line: Component + Group + Action button */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span
                        className={`badge timetable-slot-${slot.componentType}`}
                        style={{ textTransform: 'capitalize', fontWeight: 600, fontSize: 11, padding: '2px 6px' }}
                      >
                        {slot.componentType}
                      </span>
                      <strong style={{ fontSize: 13, color: 'var(--ink)' }}>
                        Group {slot.groupNumber}
                        {slot.componentType !== 'lecture' && ` · ${slot.componentType === 'lab' ? 'Lab' : 'Tut'} ${slot.tutorialNumber || 1}`}
                      </strong>
                      {isAssigned && (
                        <span className="badge success" style={{ fontSize: 10, fontWeight: 600, padding: '2px 6px' }}>
                          ✓ Assigned
                        </span>
                      )}
                    </div>

                    {editable && (
                      <button
                        type="button"
                        className={isAssigned ? "secondary danger-text" : "primary"}
                        style={{
                          padding: '3px 12px',
                          fontSize: 12,
                          fontWeight: 600,
                          minWidth: 80,
                          whiteSpace: 'nowrap'
                        }}
                        disabled={isBusy || (!isAssigned && (isFull || hasClash || atLimit))}
                        title={
                          atLimit && !isAssigned ? 'Required meetings are assigned. Unassign the meeting you want to replace first.' : isFull && !isAssigned
                            ? 'This slot is full (0 seats remaining)'
                            : hasClash
                            ? `Clashes with ${slot.clash.courseCode}`
                            : isAssigned
                            ? 'Click to remove this slot from schedule'
                            : 'Click to assign this slot'
                        }
                        onClick={() => {
                          if (isAssigned) {
                            onUnassign(slot);
                          } else {
                            onAssign(slot);
                          }
                        }}
                      >
                        {isBusy ? 'Saving…' : isAssigned ? 'Unassign' : 'Assign'}
                      </button>
                    )}
                  </div>

                  {/* Day, Time, Room, Instructor */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 12, color: 'var(--sub)' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <CalendarDays size={13} aria-hidden="true" /> <strong>{slot.day}</strong> {slot.startTime}–{slot.endTime}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><MapPin size={13} aria-hidden="true" /> {slot.room || 'Location pending'}</span>
                    {slot.instructor && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><UserRound size={13} aria-hidden="true" /> {slot.instructor}</span>}
                  </div>

                  {/* Seat capacity & clash warnings */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, fontSize: 11 }}>
                    <span style={{
                      color: isFull ? '#dc2626' : slot.remainingCapacity <= 3 ? '#d97706' : '#16a34a',
                      fontWeight: 600
                    }}>
                      {isFull ? `Full (${slot.maxCapacity}/${slot.maxCapacity})` : `${slot.remainingCapacity} seats left (${slot.assignedStudentCount}/${slot.maxCapacity})`}
                    </span>

                    {hasClash && (
                      <span style={{ color: '#dc2626', fontWeight: 600, fontSize: 11 }}>
                        ⚠️ Clashes with {slot.clash.courseCode} ({slot.clash.day} {slot.clash.startTime}–{slot.clash.endTime})
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function CreditHoursSummary({ budget, consumed }) {
  const allowed = budget.allowedHours;
  const base = budget.baseAllowance ?? allowed;
  const extra = budget.approvedExtraHours ?? 0;
  const remaining = Math.max(0, Math.round((allowed - consumed) * 1e6) / 1e6);
  const breakdown = <dl>{[
    ['Allowed (base)', base, 'Allowed credit hours'],
    ['Approved extra', extra, 'Approved extra credit hours'],
    ['Total allowed', allowed, 'Total allowed credit hours'],
    ['Selected (registered)', consumed, 'Selected credit hours'],
    ['Remaining', remaining, 'Remaining credit hours'],
  ].map(([label, value, aria]) => <div key={label}><dt>{label}</dt><dd aria-label={aria}>{value}</dd></div>)}</dl>;

  return <section className="academic-credit-summary" aria-label="Credit hours summary">
    <div className="schedule-credit-progress">
      <p>{consumed} / {allowed} credit hours used</p>
      <progress value={Math.min(Math.max(consumed, 0), allowed)} max={allowed > 0 ? allowed : 1} aria-label={`${consumed} of ${allowed} credit hours used, ${remaining} remaining`} />
    </div>
    {breakdown}
    {consumed > allowed && <p className="form-error" role="alert">This draft exceeds its current credit-hour allowance.</p>}
  </section>;

}

function DraftCoursePicker({ phase = 'mandatory', data, busy, error, onClose, onSave, onDeselect, inline = false }) {
  const options = data.courseSelection;
  const canEdit = data.permissions?.canEditDraft === true && data.availability.allowed
    && (data.schedule ? ['Draft', 'Reopened'].includes(data.schedule.status) : inline);
  const isOther = phase === 'other';
  const [chosen, setChosen] = useState([]);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const candidates = isOther ? (options.otherItems || []) : (options.mandatoryItems || []).filter(row => row.matchesTermSeason !== false);
  const pending = candidates.filter(row => chosen.includes(row.id) && !row.selected && row.eligible);
  const pendingHours = pending.reduce((sum, row) => sum + row.creditHours, 0);
  const consumed = Math.round((options.budget.consumedHours + pendingHours) * 1e6) / 1e6;
  const approvedCoverage = options.registeredApprovedCoverage + pending.reduce((sum, row) => sum + Math.min(row.creditHours, row.approvedExtraHours || 0), 0);
  const outstandingMandatory = (options.mandatoryItems || []).filter(row => !row.selected);
  const unavailableMandatory = outstandingMandatory.filter(row => !row.eligible && row.unavailableReason);
  const remainingMandatory = outstandingMandatory.length;
  const canSubmit = !busy && canEdit && consumed <= options.budget.allowedHours
    && (!isOther || options.mandatoryComplete) && (pending.length > 0 || (inline && options.mandatoryComplete));

  function disabledReason(row) {
    if (isOther && !options.mandatoryComplete) return 'Register remaining mandatory courses first.';
    if (!row.eligible) return row.unavailableReason;
    if (row.selected || chosen.includes(row.id)) return null;
    const total = consumed + row.creditHours;
    if (total > options.budget.allowedHours + 1e-8) return 'Not enough remaining credit hours.';
    const coverage = approvedCoverage + Math.min(row.creditHours, row.approvedExtraHours || 0);
    if (total - options.budget.baseAllowance > coverage + 1e-8) return 'Extra hours must be approved and activated for these courses.';
    if (options.hasBachelorProject) {
      if ((row.approvedExtraHours || 0) < row.creditHours) return 'Accompanying courses need approved and settled extra hours.';
      const counts = { ...options.bachelorCounts };
      for (const selected of [...pending, row]) counts[selected.bachelorKind || 'unsupported']++;
      if (counts.unsupported || counts.core > 2 || counts.humanities > 2 || counts.core + counts.humanities > 4) return 'Bachelor project limit: two core courses and two humanities.';
    }
    return null;
  }

  async function save(event) {
    event.preventDefault();
    if (!canSubmit) return;
    const result = await onSave(pending.map(row => row.id), phase);
    if (!result) return;
    setChosen([]);
    if (pending.length) setMessage(pending.length + ' course(s) added to registered courses.');
  }

  const filtered = candidates.filter(row => (row.code + ' ' + row.name).toLowerCase().includes(search.toLowerCase().trim()));
  const title = isOther ? 'Select eligible courses' : 'Select failed and unattended courses';
  const subtitle = isOther ? 'Register eligible term courses for this draft schedule.' : 'Register mandatory courses for this draft schedule.';
  const inlineLabel = isOther ? 'Create schedule' : (remainingMandatory > pending.length ? 'Save mandatory courses' : 'Continue to non-mandatory courses');
  const submitLabel = busy ? 'Saving…' : inline ? inlineLabel : isOther ? 'Add selected courses' : 'Add selected mandatory courses';

  const form = <form className={inline ? 'schedule-step-form data-card' : 'modal-body'} style={inline ? undefined : { padding: 24 }} onSubmit={save}>
      {inline && <h2>{isOther ? 'Non-mandatory courses' : 'Mandatory courses & credit hours'}</h2>}
      <CreditHoursSummary budget={options.budget} consumed={consumed} />
      {!inline && <h3>{isOther ? 'Eligible non-mandatory courses' : 'Failed and unattended courses'}</h3>}
      {!isOther && !options.mandatoryComplete && !unavailableMandatory.length && <PortalState tone="info" compact title={`${remainingMandatory} mandatory ${remainingMandatory === 1 ? 'course' : 'courses'} remaining`} description="Register these courses or obtain approval to remove them before adding optional courses." />}
      {!isOther && unavailableMandatory.length > 0 && <PortalState tone="info" compact title="Mandatory courses are blocking this draft" description="Resolve these courses before continuing.">
        <ul className="schedule-project-reasons">{unavailableMandatory.map(row => <li key={row.id}><strong>{row.code}</strong> · {row.unavailableReason}</li>)}</ul>
      </PortalState>}
      {isOther && !options.mandatoryComplete && <PortalState tone="info" compact title="Optional courses are locked" description="Register the remaining failed and unattended courses or obtain approval for their removal." />}
      {options.removedMandatoryCount > 0 && <p className="muted">{options.removedMandatoryCount} course(s) excluded because removal was approved for this term.</p>}
      {options.budget.remainingHours === 0 && <PortalState tone="info" compact title="No credit hours remaining" description="Additional courses require approved, activated extra hours." />}
      <label>Search courses<input type="search" value={search} disabled={busy} onChange={event => setSearch(event.target.value)} placeholder="Course code or name" /></label>
      {!filtered.length ? <div className="schedule-course-feedback"><PortalState
        tone={candidates.length ? 'filtered' : 'empty'}
        title={candidates.length ? 'No matching courses' : isOther ? 'No eligible non-mandatory courses' : 'No mandatory courses to register'}
        description={candidates.length ? 'Try a different course code or name, or clear the search.'
          : isOther ? 'No additional eligible courses are available for this term. You can continue to the timetable.'
            : options.mandatoryItems?.length ? 'No failed or unattended courses match this term. Existing mandatory-course requirements still apply.'
            : 'No failed or unattended courses require registration for this term. Continue to non-mandatory courses.'}
        actionLabel={candidates.length ? 'Clear search' : undefined}
        onAction={candidates.length ? () => setSearch('') : undefined} />
      </div> :
        <div className="table-scroll course-picker-table" style={{ maxHeight: 340, overflowY: 'auto', marginTop: 16 }}><table>
          <thead><tr><th><span className="sr-only">Select</span></th><th>Course</th><th>Name</th><th>Hours</th><th>Status</th></tr></thead>
          <tbody>{filtered.map(row => {
            const checked = row.selected || chosen.includes(row.id);
            const reason = disabledReason(row);
            const disabled = busy || !canEdit || (row.selected ? !onDeselect : !row.eligible || (isOther && !options.mandatoryComplete) || (!checked && Boolean(reason)));
            function toggleCourse() {
              if (disabled) return;
              if (row.selected) { onDeselect?.(row.id); return; }
              setChosen(current => current.includes(row.id) ? current.filter(id => id !== row.id) : [...current, row.id]);
            }
            return <ClickableTableRow key={row.id} disabled={disabled} onOpen={toggleCourse}
              label={`${checked ? 'Deselect' : 'Select'} ${row.code}: ${row.name}`} aria-selected={checked}>
              <td><input type="checkbox" aria-label={'Select ' + row.code} checked={checked}
                disabled={disabled} onChange={toggleCourse} /></td>
              <td><strong>{row.code}</strong></td><td>{row.name}</td><td>{row.creditHours ?? 'Unavailable'}</td>
              <td>{row.selected ? 'Registered' : reason || (row.reasons?.length ? row.reasons.join(', ') : 'Eligible')}</td>
            </ClickableTableRow>;
          })}</tbody>
        </table></div>}
      {message && <p className="success-message" role="status">{message}</p>}
      {error && <div className="schedule-course-feedback"><PortalState tone="error" title="Course selection could not be saved" description={error} /></div>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 12, marginTop: 20 }}>
        {onClose && <button type="button" className="secondary" disabled={busy} onClick={onClose}>{inline ? 'Back to mandatory courses' : 'Close'}</button>}
        <button type="submit" className="primary" disabled={!canSubmit}>
          {submitLabel}
        </button>
      </div>
      {!inline && <p className="muted">Hours update as you select courses. Saving registers the courses. Lecture, tutorial and lab slots are assigned separately.</p>}
    </form>;
  return inline ? form : <Modal title={title} subtitle={subtitle} onClose={onClose} busy={busy}>{form}</Modal>;
}

function MandatoryRemovalForm({ data, busy, onSubmit }) {
  const [error, setError] = useState('');
  const [courseId, setCourseId] = useState('');
  const [category, setCategory] = useState('Makeup Eligibility');
  const [attempt, setAttempt] = useState('First Makeup');
  const [details, setDetails] = useState('');
  const [message, setMessage] = useState('');
  const requests = data.courseSelection.removalRequests || [];
  const mandatoryCandidates = data.courseSelection.mandatoryItems.filter(c => /^[a-f0-9]{24}$/i.test(c.id));
  const candidates = mandatoryCandidates.filter(c =>
    !requests.some(r => r.courseId === c.id && ['Pending', 'Approved'].includes(r.status)));
  const selectedCandidate = candidates.find(candidate => candidate.id === courseId);
  const failedCourseCount = data.courseSelection.mandatoryItems.filter(candidate => candidate.reasons.includes('Failed')).length;
  const makeupEligible = Boolean(selectedCandidate?.reasons.includes('Failed'));
  const secondMakeupEligible = makeupEligible && failedCourseCount >= 1 && failedCourseCount <= 2;
  const editable = data.availability.allowed && (!data.schedule || ['Draft', 'Reopened'].includes(data.schedule.status));
  async function submit(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    const result = await onSubmit({ courseId, reasonCategory: category, reasonDetails: details,
      ...(category === 'Makeup Eligibility' ? { makeupAttempt: attempt } : {}) }, setError);
    if (result) { setCourseId(''); setDetails(''); setMessage('Removal request sent to the coordinator. The course remains mandatory until approved.'); }
  }
  return <section className="data-card mandatory-removal-card" style={{ padding: 24 }} aria-label="Mandatory course removal">
    <h2>Request mandatory course removal</h2>
    <p>Request removal of a failed or unattended course. Pending and rejected requests do not remove the course or free its credit hours.</p>
    {candidates.length ? <form className="mandatory-removal-form" onSubmit={submit}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 16 }}>
        <label>Mandatory course<PortalSelect aria-label="Mandatory course" required value={courseId} disabled={busy || !editable} onChange={e => setCourseId(e.target.value)}>
          <option value="">Select a failed or unattended course</option>{candidates.map(c => <option key={c.id} value={c.id}>{c.code} — {c.name} ({c.reasons.join(', ')})</option>)}
        </PortalSelect></label>
        <label>Removal reason<PortalSelect aria-label="Removal reason" value={category} disabled={busy || !editable} onChange={e => setCategory(e.target.value)}>
          <option>Makeup Eligibility</option><option>Deferral (&gt;157 hours)</option><option>Restricted Course Pair</option>
        </PortalSelect></label>
        {category === 'Makeup Eligibility' && <label>Makeup attempt<PortalSelect aria-label="Makeup attempt" value={attempt} disabled={busy || !editable} onChange={e => setAttempt(e.target.value)}><option>First Makeup</option><option>Second Makeup</option></PortalSelect></label>}
      </div>
      {category === 'Makeup Eligibility' && <p className="muted">First makeup is available to all students. Second makeup requires one or two failed courses.</p>}
      {category === 'Deferral (>157 hours)' && <p className="muted">Deferral requires more than 157 completed credit hours.</p>}
        <label>Reason details<textarea aria-label="Reason details" required maxLength={2000} rows={3} value={details} disabled={busy || !editable} onChange={e => setDetails(e.target.value)} placeholder={category === 'Restricted Course Pair' ? 'Name both restricted CS, Math or Physics courses and explain why they would be taken in the same term.' : 'Explain why this mandatory designation should be removed.'} /></label>
      {category === 'Makeup Eligibility' && <p className="muted">A first makeup is available for every failed course. A second makeup is available only when the student has one or two failed courses. Unattended courses are not makeup eligible.</p>}
      {category === 'Restricted Course Pair' && <p className="muted">Identify both courses in the restricted pair and explain why they would be taken in the same term.</p>}
      <button type="submit" className="primary" disabled={busy || !editable || !courseId || !details.trim() || (category === 'Makeup Eligibility' && (!makeupEligible || (attempt === 'Second Makeup' && !secondMakeupEligible)))} >Send removal request</button>
      {error && <PortalState tone="error" compact title="Removal request could not be sent" description={error} />}
    </form> : <p role="status">{mandatoryCandidates.length === 0
      ? 'This student has no recorded failed or unattended courses with a valid course record, so there is no course to select for removal.'
      : 'Every currently failed or unattended course already has a pending or approved removal request, so none is available for a new request.'} Existing requests are listed below.</p>}
    {message && <p role="status" className="success-message">{message}</p>}
    {requests.length > 0 && <div className="table-scroll mandatory-table-scroll" style={{ marginTop: 20 }}><table className="mandatory-requests-table"><thead><tr><th>Course</th><th>Reason</th><th>Status</th><th>Coordinator response</th></tr></thead><tbody>{requests.map(r => <tr key={r.id}><td>{r.courseCode}</td><td>{r.reasonCategory}<p>{r.reasonDetails}</p></td><td>{r.status}</td><td>{r.responseNote || 'Awaiting decision'}</td></tr>)}</tbody></table></div>}
  </section>;
}

export function MandatoryRemovalRequestsPage() {
  const [requests, setRequests] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState('');
  const [advisors, setAdvisors] = useState([]);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState({ advisorId: '', status: '', dateFrom: '', dateTo: '' });
  const { advisorId, status, dateFrom, dateTo } = draft;
  const setDraftField = (key, value) => setDraft(current => ({ ...current, [key]: value }));
  useEffect(() => {
    const controller = new AbortController();
    getMandatoryRemovalRequests(controller.signal).then(result => { if (!controller.signal.aborted) { setRequests(result.requests); setAdvisors(result.advisors || []); } })
      .catch(e => { if (!controller.signal.aborted) setError(errorMessage(e, 'Unable to load removal requests.')); });
    return () => controller.abort();
  }, [revision]);
  const selected = requests?.find(r => r.id === selectedId);
  const invalidDates = draft.dateFrom && draft.dateTo && draft.dateFrom > draft.dateTo;
  const query = search.trim().toLowerCase();
  const filteredRequests = (requests || []).filter(r => {
    const submitted = cairoDateKey(r.createdAt);
    if ((dateFrom || dateTo) && !submitted) return false;
    return (!query || [r.universityId, r.courseCode, r.advisorName, r.advisorEmail].some(value => String(value || '').toLowerCase().includes(query)))
      && (!advisorId || r.advisorId === advisorId) && (!status || r.status === status)
      && (!dateFrom || submitted >= dateFrom) && (!dateTo || submitted <= dateTo);
  });
  async function decide(decision) {
    if (!selected || busy || !note.trim()) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await reviewMandatoryRemoval(selected.id, { decision, responseNote: note, expectedVersion: selected.version });
      setRequests(result.requests); setAdvisors(result.advisors || []); setSelectedId(null); setNote(''); setNotice('Removal request ' + decision.toLowerCase() + '.');
    } catch (e) { setError(errorMessage(e, 'Unable to review the request.')); setRevision(value => value + 1); }
    finally { setBusy(false); }
  }
  return <div className="page-container mandatory-removal-requests-page">
    {notice && <p className="success-message" role="status">{notice}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <RequestFilterToolbar value={search} onSearch={setSearch} label="Search removal requests" placeholder="Student ID, course code, advisor or email">
      <label>Advisor<PortalSelect aria-label="Filter by advisor" value={draft.advisorId} onChange={e => setDraftField('advisorId', e.target.value)}><option value="">All advisors</option>{advisors.map(a => <option key={a.id} value={a.id}>{a.fullName}</option>)}</PortalSelect></label>
      <label>Request status<PortalSelect aria-label="Request status" value={draft.status} onChange={e => setDraftField('status', e.target.value)}><option value="">All statuses</option><option>Pending</option><option>Approved</option><option>Rejected</option></PortalSelect></label>
      <label>Submitted from<input type="date" aria-label="Submitted from" value={draft.dateFrom} max={draft.dateTo || undefined} onChange={e => setDraftField('dateFrom', e.target.value)} /></label>
      <label>Submitted to<input type="date" aria-label="Submitted to" value={draft.dateTo} min={draft.dateFrom || undefined} onChange={e => setDraftField('dateTo', e.target.value)} /></label>
      {invalidDates && <p className="form-error" role="alert">The submission start date must be on or before the end date.</p>}
    </RequestFilterToolbar>
    {!requests ? <ResourceState loading={!error} error={error} retry={() => setRevision(r => r + 1)} /> : <section id="mandatory-removal-requests" className="data-card">
      {filteredRequests.length ? <div className="table-scroll"><table><thead><tr><th>Student</th><th>Course</th><th>Advisor</th><th>Academic term</th><th>Submitted</th><th>Status</th></tr></thead><tbody>{filteredRequests.map(r => <ClickableTableRow key={r.id} className={r.status === 'Pending' ? 'request-needs-review' : ''} disabled={busy} onOpen={() => { setSelectedId(r.id); setNote(''); setError(''); }} label={`${r.status === 'Pending' ? 'Review' : 'View details for'} ${r.courseCode} removal request from ${r.studentName}`}>
        <td>{r.studentName}<p className="muted">{r.universityId || 'No student ID'}</p></td><td>{r.courseCode}<p>{r.courseName}</p></td><td>{r.advisorName}<p className="muted">{r.advisorEmail}</p></td><td>{r.termName}</td><td>{formatDateTime(r.createdAt)}</td><td><StatusBadge>{r.status === 'Pending' ? 'Pending review' : r.status}</StatusBadge></td>
      </ClickableTableRow>)}</tbody></table></div> : <PortalState tone={requests.length ? 'filtered' : 'empty'} title={requests.length ? 'No matching removal requests' : 'No removal requests'} description={requests.length ? 'Try another search or clear the filters.' : 'Requests will appear here when advisors submit them.'} />}
    </section>}
    {requests && <PageNumbers page={1} total={filteredRequests.length} limit={Math.max(1, filteredRequests.length)} noun="requests" />}
    {selected && <RemovalRequestDialog selected={selected} busy={busy} error={error} note={note} onNote={setNote} onClose={() => setSelectedId(null)} onDecision={decide} />}
  </div>;
}


function RemovalRequestDialog({ selected, busy, error, note, onNote, onClose, onDecision }) {
  const pending = selected.status === 'Pending';
  const facts = [
    ['Course', selected.courseName ? selected.courseCode + ' · ' + selected.courseName : selected.courseCode],
    ['Credit hours', selected.creditHours ?? '—'],
    ['Academic term', selected.termName || '—'],
    ['Submitted', formatDateTime(selected.createdAt)],
  ];
  return <Modal bare title="Mandatory course removal request" onClose={onClose} busy={busy} showClose={false}>
    <div className="removal-dialog">
      <div className="removal-dialog-summary">
        <div><h3>{selected.studentName}</h3><p>Student ID {selected.universityId || 'Not recorded'}</p></div>
        <StatusBadge>{selected.status}</StatusBadge>
      </div>
      <dl className="removal-dialog-facts">
        {facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        <div className="removal-dialog-wide"><dt>Requested by</dt><dd>{selected.advisorName}<span>{selected.advisorEmail}</span></dd></div>
      </dl>
      <section className="removal-dialog-block" aria-label="Reason for removal">
        <h3>Reason for removal</h3>
        <span className="removal-dialog-tag">{selected.reasonCategory}</span>
        <p className="removal-dialog-text">{selected.reasonDetails}</p>
      </section>
      {pending ? <>
        <p className="removal-dialog-note">Approval removes this course from the mandatory list and its unprocessed draft, including assigned slots. Rejection leaves it mandatory.</p>
        <label className="removal-dialog-field">Coordinator response note<textarea aria-label="Coordinator response note" rows={3} required maxLength={2000} disabled={busy} value={note} onChange={e => onNote(e.target.value)} /></label>
      </> : <section className="removal-dialog-block removal-dialog-response" aria-label="Coordinator response">
        <h3>Coordinator response</h3>
        <p className="removal-dialog-text">{selected.responseNote}</p>
        <p className="removal-dialog-meta">{selected.reviewer}{selected.reviewedAt ? ' · ' + formatDateTime(selected.reviewedAt) : ''}</p>
      </section>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
    <div className="modal-actions">
      <button type="button" className="secondary" disabled={busy} onClick={onClose}>Close</button>
      {pending && <>
        <button type="button" className="secondary" disabled={busy || !note.trim()} onClick={() => onDecision('Rejected')}>Reject request</button>
        <button type="button" className="primary" disabled={busy || !note.trim()} onClick={() => onDecision('Approved')}>Approve removal</button>
      </>}
    </div>
  </Modal>;
}
