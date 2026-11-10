import { useEffect, useRef, useState, useCallback } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useAuth } from '../../context/authSession';
import ResourceState from '../admin/ResourceState';
import Modal from '../admin/Modal';
import TimetableGrid from '../schedule/TimetableGrid';
import StudentPreferencesPanel from '../advising/StudentPreferencesPanel';
import MandatoryCoursesPanel from '../advising/MandatoryCoursesPanel';
import { getBachelorProjectContext, saveBachelorProjectSeason, createOpenDraft, addBachelorProjectToDraft, getDraftCourseSelection, addDraftCourses, getDraftCourseSlots, assignDraftSlots, changeDraftSlot, removeDraftSlot, requestMandatoryRemoval, getMandatoryRemovalRequests, reviewMandatoryRemoval } from '../../api/bachelorProjectApi';
import { removeCourseFromDraft as removeDraftCourse, saveDraftSchedule } from '../../api/scheduleLifecycleApi';
import RemoveCourseFromDraftButton from './RemoveCourseFromDraftButton';
import SaveDraftScheduleButton from './SaveDraftScheduleButton';
import { ScheduleLifecycleControls } from './ProcessScheduleButton';
import DraftValidationErrorsAlert from './DraftValidationErrorsAlert';
import { errorMessage } from '../../api/errorMessage';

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
        setMutationError(errorMessage(failure, 'Could not save this change.'));
        try {
          const data = await (options.recover ? options.recover() : getBachelorProjectContext(studentId));
          if (lifecycle.active && lifecycle.version === version) setState({ studentId, data });
        } catch { /* Keep the mutation error and the last valid view. */ }
      }
      return null;
    } finally { setBusy(false); }
  }
  const current = state?.studentId === studentId ? state : null;
  return { data: current?.data, loadError: current?.error, busy, error: mutationError, run,
    reload: () => { setMutationError(''); setReloadKey(key => key + 1); } };
}

// Selection lives on the student details page; the separate draft displays the timetable and preferences.
export default function BachelorProjectSelectModal({ studentId, onDraftChanged }) {
  const resource = useBachelorProject(studentId);
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [pickingPhase, setPickingPhase] = useState(null);
  const [selectedCourseForSlots, setSelectedCourseForSlots] = useState(null);
  const [notice, setNotice] = useState('');
  const data = resource.data;
  if (!data) return <ResourceState loading={!resource.loadError} error={resource.loadError} retry={resource.reload} />;
  const registered = data.schedule?.selectedCourses.some(row => row.isBachelorProject);
  const editable = !data.schedule || ['Draft', 'Reopened'].includes(data.schedule.status);
  const base = user.role === 'Coordinator' ? '/coordinator' : '/advisor';
  async function createDraft() {
    const result = await resource.run(() => createOpenDraft(studentId));
    if (!result) return;
    onDraftChanged?.();
    navigate(base + '/students/' + studentId + '/draft', { state: { returnTo: location.pathname } });
  }
  async function openCourses(phase = 'mandatory') {
    const result = await resource.run(async () => {
      if (!data.schedule) await createOpenDraft(studentId);
      return getDraftCourseSelection(studentId);
    });
    if (result) setPickingPhase(phase);
  }
  async function saveCourses(courseIds, phase) {
    const result = await resource.run(() => addDraftCourses(studentId, data.schedule.version, phase, courseIds), { recover: () => getDraftCourseSelection(studentId) });
    if (result) { setNotice('Selected courses added to registered courses.'); onDraftChanged?.(); }
    return result;
  }
  async function removeCourse(courseId) {
    if (!data.schedule) return;
    const result = await resource.run(() => removeDraftCourse(studentId, courseId, data.schedule.version), { recover: () => getDraftCourseSelection(studentId) });
    if (result) { setNotice('Course removed from draft schedule.'); onDraftChanged?.(); }
    return result;
  }
  async function removeSlot(slotId) {
    if (!data.schedule) return;
    const result = await resource.run(
      () => removeDraftSlot(studentId, slotId, data.schedule.version),
      { recover: () => getBachelorProjectContext(studentId) }
    );
    if (result) {
      setNotice('Time slot removed from schedule.');
      onDraftChanged?.();
    }
    return result;
  }
  async function addProject() {
    setNotice('');
    const result = await resource.run(async () => {
      const current = data.schedule ? data : await createOpenDraft(studentId);
      return addBachelorProjectToDraft(studentId, current.schedule.version);
    });
    if (result) { setNotice('Bachelor Project added to registered courses.'); onDraftChanged?.(); }
  }
  async function submitRemoval(body) {
    const result = await resource.run(async () => {
      const current = data.schedule ? data : await createOpenDraft(studentId);
      return requestMandatoryRemoval(studentId, { ...body, expectedVersion: current.schedule.version });
    });
    if (result) onDraftChanged?.();
    return result;
  }
  return <section className="data-card" aria-label="Draft schedule setup" style={{ padding: 24, marginTop: 24, marginBottom: 24 }}>
    <h2>Schedule course selection</h2>
    <p>Select failed/unattended courses, eligible term courses, and register an eligible Bachelor Project before opening the draft timetable.</p>
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 16 }}>
      <button type="button" className="secondary" disabled={resource.busy || !data.availability.allowed || !editable} onClick={() => openCourses('mandatory')}>Select mandatory courses</button>
      <button type="button" className="secondary" disabled={resource.busy || !data.availability.allowed || !editable} onClick={() => openCourses('other')}>Select eligible courses</button>
      <label>Bachelor Project season
        <select aria-label="Bachelor Project season" value={data.selection.season || ''}
          disabled={resource.busy || !data.availability.allowed || !editable || registered || !data.eligibility?.eligible}
          onChange={async event => {
            const result = await resource.run(() => saveBachelorProjectSeason(studentId, event.target.value, data.selection.version));
            if (result) { setNotice('Bachelor Project season saved.'); onDraftChanged?.(); }
          }}>
          <option value="" disabled>Select a season</option><option value="Winter">Winter</option><option value="Spring">Spring</option>
        </select>
      </label>
      <button type="button" className="primary" disabled={resource.busy || !data.projectRegistration?.allowed} onClick={addProject}>{registered ? 'Bachelor Project Added' : 'Add Bachelor Project'}</button>
      <button type="button" className="secondary" disabled={resource.busy || !data.availability.allowed || !editable} onClick={createDraft}>
        {data.schedule ? 'Open Draft Schedule' : 'Create a New Draft Schedule'}
      </button>
      {data.schedule && <SaveDraftScheduleButton key={data.schedule.id} studentId={studentId} schedule={data.schedule}
        busy={resource.busy} disabled={!data.availability.allowed}
        onSave={() => resource.run(() => saveDraftSchedule(studentId, data.schedule.version))}
        onSaved={() => onDraftChanged?.()} />}
    </div>
    {data.schedule && ['Draft', 'Reopened', 'Ready for Student Review'].includes(data.schedule.status) &&
      <DraftValidationErrorsAlert studentId={studentId} schedule={data.schedule} busy={resource.busy} />}
    <ScheduleLifecycleControls studentId={studentId} schedule={data.schedule} busy={resource.busy} availability={data.availability} onChanged={() => { resource.reload(); onDraftChanged?.(); }} />
    {data.term && <p className="muted">Current draft term: {data.term.name} ({data.term.season}). Bachelor Project limit: two core courses and two humanities.</p>}
    {data.selection.season && <p className="muted">Recorded Bachelor Project season: {data.selection.season}.</p>}
    {data.projectRegistration?.reason && <p role="status">{data.projectRegistration.reason}</p>}
    {data.courseSelection && <CreditHoursSummary budget={data.courseSelection.budget} consumed={data.courseSelection.budget.consumedHours} />}
    {data.schedule?.selectedCourses.length > 0 && <div className="table-scroll"><table>
      <thead><tr>
        <th>Registered course</th>
        <th>Name</th>
        <th>Credit hours</th>
        <th>Type</th>
        <th>Assigned slots</th>
        {editable && <th>Action</th>}
      </tr></thead>
      <tbody>{data.schedule.selectedCourses.map(row => {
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
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {assignedForCourse.map(s => (
                  <span key={s._id || s.slotId} className="badge" style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <strong style={{ textTransform: 'capitalize' }}>{s.componentType}:</strong> {s.day?.slice(0, 3)} {s.startTime} (G{s.groupNumber})
                    {editable && (
                      <button
                        type="button"
                        className="link danger-text"
                        style={{ padding: 0, marginLeft: 2, border: 'none', background: 'none', cursor: 'pointer', fontWeight: 'bold' }}
                        title={`Remove ${s.componentType} slot`}
                        disabled={resource.busy}
                        onClick={() => removeSlot(s._id || s.slotId)}
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}
          </td>
          {editable && <td>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              {!row.isBachelorProject && (
                <button
                  type="button"
                  className="secondary"
                  style={{ padding: '4px 8px', fontSize: 13 }}
                  disabled={resource.busy}
                  onClick={() => setSelectedCourseForSlots(row)}
                >
                  Manage Slots
                </button>
              )}
              {!row.isMandatory && !row.isBachelorProject ? (
                <RemoveCourseFromDraftButton studentId={studentId} course={row} schedule={data.schedule}
                  busy={resource.busy} disabled={!data.availability.allowed} onRemove={removeCourse} />
              ) : null}
            </div>
          </td>}
        </tr>;
      })}</tbody>
    </table></div>}
    {notice && <p className="success-message" role="status">{notice}</p>}
    {resource.error && <p className="form-error" role="alert">{resource.error}</p>}
    {!data.availability.allowed && <p role="status">{data.availability.reason}</p>}
    {!editable && <p>This schedule is {data.schedule.status}. Reopen it through the schedule workflow before editing.</p>}
    {pickingPhase && data.courseSelection && <DraftCoursePicker phase={pickingPhase} data={data} busy={resource.busy} error={resource.error} onClose={() => setPickingPhase(null)} onSave={saveCourses} />}
    {user.role === 'Advisor' && data.courseSelection && <MandatoryRemovalForm data={data} busy={resource.busy} error={resource.error} onSubmit={submitRemoval} />}
    <div style={{ marginTop: 24, paddingTop: 24, borderTop: '1px solid var(--border)' }}>
      <MandatoryCoursesPanel studentId={studentId} termId={data.term?.id} />
    </div>
    {selectedCourseForSlots && (
      <CourseSlotsModal
        studentId={studentId}
        course={selectedCourseForSlots}
        scheduleVersion={data.schedule.version}
        busy={resource.busy}
        onClose={() => setSelectedCourseForSlots(null)}
        onRefreshSchedule={async () => {
          await resource.reload();
          onDraftChanged?.();
        }}
      />
    )}
  </section>;

}

export function AdvisingDraftSchedulePage() {
  const { studentId } = useParams();
  const { user } = useAuth();
  const location = useLocation();
  const resource = useBachelorProject(studentId);
  const [pickingPhase, setPickingPhase] = useState(null);
  const [expandedCourseId, setExpandedCourseId] = useState(null);
  const [notice, setNotice] = useState('');
  const data = resource.data;
  const base = user.role === 'Coordinator' ? '/coordinator' : '/advisor';
  const defaultReturn = base + (user.role === 'Advisor' ? '/advising-students/' : '/students/') + studentId;
  const allowedReturns = [base + '/students/' + studentId, base + '/advising-students/' + studentId];
  const returnTo = allowedReturns.includes(location.state?.returnTo) ? location.state.returnTo : defaultReturn;
  const back = <Link className="secondary" to={returnTo}>Back to student details</Link>;

  if (!data) return <div className="page-container" style={{ padding: 24 }}>{back}<ResourceState loading={!resource.loadError} error={resource.loadError} retry={resource.reload} /></div>;
  if (!data.schedule) return <div className="page-container" style={{ padding: 24 }}>{back}<div className="resource-state">No draft exists for the current term. Create one from the student details page.</div></div>;

  const schedule = data.schedule;
  const editable = ['Draft', 'Reopened'].includes(schedule.status);
  const courseBudget = data.courseSelection?.budget || {
    baseAllowance: schedule.allowedCreditHours,
    approvedExtraHours: Math.max(0, schedule.totalRegisteredHours + (schedule.remainingCreditHours || 0) - schedule.allowedCreditHours),
    allowedHours: Math.max(schedule.allowedCreditHours, schedule.totalRegisteredHours + (schedule.remainingCreditHours || 0)),
    consumedHours: schedule.totalRegisteredHours,
  };

  async function openCourses(phase = 'mandatory') {
    const result = await resource.run(async () => {
      return getDraftCourseSelection(studentId);
    });
    if (result) setPickingPhase(phase);
  }

  async function saveCourses(courseIds, phase) {
    const result = await resource.run(
      () => addDraftCourses(studentId, schedule.version, phase, courseIds),
      { recover: () => getDraftCourseSelection(studentId) }
    );
    if (result) {
      setNotice('Selected courses added to registered courses.');
    }
    return result;
  }

  async function removeCourse(courseId) {
    const result = await resource.run(
      () => removeDraftCourse(studentId, courseId, schedule.version),
      { recover: () => getDraftCourseSelection(studentId) }
    );
    if (result) {
      setNotice('Course removed from draft schedule.');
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

  return (
    <div className="page-container" style={{ padding: '20px 24px' }}>
      <div className="page-heading" style={{ marginBottom: 12 }}>
        {back}
        <div>
          <h1 style={{ fontSize: 24, margin: '4px 0' }}>Student Academic Schedule</h1>
          <p style={{ margin: 0, color: '#64748b', fontSize: 14 }}>
            {data.student.fullName} · {data.term.name} · <strong style={{ color: editable ? '#2563eb' : '#64748b' }}>{schedule.status}</strong>
          </p>
        </div>
        <button type="button" className="secondary" disabled={resource.busy} onClick={resource.reload}>
          Refresh schedule
        </button>
        {editable && <SaveDraftScheduleButton key={schedule.id} studentId={studentId} schedule={schedule}
          busy={resource.busy} disabled={!data.availability.allowed}
          onSave={() => resource.run(() => saveDraftSchedule(studentId, schedule.version))} />}
      </div>

      <ScheduleLifecycleControls studentId={studentId} schedule={schedule} busy={resource.busy} availability={data.availability} onChanged={resource.reload} />
      {/* Credit Hours Summary Bar placed directly above the schedule */}
      <CreditHoursSummary budget={courseBudget} consumed={courseBudget.consumedHours} />
      {['Draft', 'Reopened', 'Ready for Student Review'].includes(schedule.status) &&
        <DraftValidationErrorsAlert studentId={studentId} schedule={schedule} busy={resource.busy} />}

      {notice && <p className="success-message" role="status" style={{ margin: '8px 0 16px' }}>{notice}</p>}
      {resource.error && <p className="form-error" role="alert" style={{ margin: '8px 0 16px' }}>{resource.error}</p>}

      {/* Side-by-side workspace: Timetable on left, Registered Courses & Slots Accordion on right */}
      <div
        className="schedule-workspace-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1.45fr) minmax(360px, 460px)',
          gap: 20,
          alignItems: 'start'
        }}
      >
        {/* Left Column: Weekly Timetable Grid */}
        <div style={{ minWidth: 0, position: 'sticky', top: 16 }}>
          <TimetableGrid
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
        </div>

        {/* Right Column: Registered Courses List with expandable slot assignment */}
        <div style={{ minWidth: 0 }}>
          <RegisteredCoursesSidebar
            studentId={studentId}
            schedule={schedule}
            editable={editable}
            availability={data.availability}
            busy={resource.busy}
            onOpenAddCourses={openCourses}
            onRemoveCourse={removeCourse}
            onReloadSchedule={resource.reload}
            expandedCourseId={expandedCourseId}
            setExpandedCourseId={setExpandedCourseId}
            setGlobalNotice={setNotice}
          />
        </div>
      </div>

      {/* Collapsible Student Preferences & Requests Panel below the side-by-side view */}
      <details className="data-card" style={{ marginTop: 24, padding: 16 }}>
        <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: 15, color: '#1e293b' }}>
          Student Preferences & Advising Notes
        </summary>
        <div style={{ marginTop: 16 }}>
          <StudentPreferencesPanel key={studentId + ':' + data.term.id} studentId={studentId} termId={data.term.id} />
        </div>
      </details>

      {pickingPhase && data.courseSelection && (
        <DraftCoursePicker
          phase={pickingPhase}
          data={data}
          busy={resource.busy}
          error={resource.error}
          onClose={() => setPickingPhase(null)}
          onSave={saveCourses}
        />
      )}
    </div>
  );
}

function RegisteredCoursesSidebar({
  studentId,
  schedule,
  editable,
  availability,
  busy,
  onOpenAddCourses,
  onRemoveCourse,
  onReloadSchedule,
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
      const existingSameType = (schedule.assignedSlots || []).find(
        s => (String(s.course) === String(courseId) || s.courseCode === course.courseCode) &&
             s.componentType === slot.componentType
      );

      if (existingSameType) {
        await changeDraftSlot(studentId, existingSameType._id || existingSameType.slotId, slotId, schedule.version);
        setGlobalNotice?.(`Assigned ${course.courseCode} ${slot.componentType} (switched slot).`);
      } else {
        await assignDraftSlots(studentId, courseId, [slotId], schedule.version);
        setGlobalNotice?.(`Assigned ${course.courseCode} ${slot.componentType} (Group ${slot.groupNumber}).`);
      }
      await onReloadSchedule?.();
      await loadSlotsForCourse(courseId);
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
      await removeDraftSlot(studentId, targetSlotId, schedule.version);
      setGlobalNotice?.(`Unassigned ${course.courseCode} ${slot.componentType}.`);
      await onReloadSchedule?.();
      await loadSlotsForCourse(courseId);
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
    <section className="data-card" aria-label="Draft registered courses" style={{ padding: 18, height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 14, borderBottom: '1px solid #e2e8f0', paddingBottom: 12 }}>
        <div>
          <h2 style={{ fontSize: 18, margin: 0, fontWeight: 700, color: '#1e293b' }}>
            Registered Courses ({schedule.selectedCourses.length})
          </h2>
          <small style={{ color: '#64748b' }}>Click a course to view and assign/unassign slots</small>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="secondary"
            style={{ padding: '4px 10px', fontSize: 12 }}
            disabled={busy || !availability.allowed || !editable}
            onClick={() => onOpenAddCourses('mandatory')}
            title="Register failed and unattended mandatory courses"
          >
            + Mandatory
          </button>
          <button
            type="button"
            className="secondary"
            style={{ padding: '4px 10px', fontSize: 12 }}
            disabled={busy || !availability.allowed || !editable}
            onClick={() => onOpenAddCourses('other')}
            title="Register eligible term courses"
          >
            + Eligible
          </button>
        </div>
      </div>

      {actionError && (
        <p className="form-error" role="alert" style={{ marginBottom: 12, padding: '8px 12px' }}>
          {actionError}
        </p>
      )}

      {!schedule.selectedCourses.length ? (
        <div style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>
          <p style={{ margin: '0 0 12px' }}>No courses have been added to this draft schedule.</p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
            <button
              type="button"
              className="primary"
              style={{ padding: '6px 14px', fontSize: 13 }}
              disabled={busy || !availability.allowed || !editable}
              onClick={() => onOpenAddCourses('mandatory')}
            >
              Select Mandatory Courses
            </button>
            <button
              type="button"
              className="secondary"
              style={{ padding: '6px 14px', fontSize: 13 }}
              disabled={busy || !availability.allowed || !editable}
              onClick={() => onOpenAddCourses('other')}
            >
              Select Eligible Courses
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto', maxHeight: 'calc(100vh - 270px)', paddingRight: 4 }}>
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
                  border: isExpanded ? '1px solid #3b82f6' : '1px solid #e2e8f0',
                  borderRadius: 8,
                  backgroundColor: '#ffffff',
                  boxShadow: isExpanded ? '0 2px 8px rgba(59, 130, 246, 0.12)' : '0 1px 3px rgba(0, 0, 0, 0.05)',
                  transition: 'border-color 150ms ease, box-shadow 150ms ease',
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
                    backgroundColor: isExpanded ? '#f0f7ff' : '#f8fafc',
                    borderBottom: isExpanded ? '1px solid #bfdbfe' : 'none',
                    userSelect: 'none'
                  }}
                  onClick={() => {
                    const nextId = isExpanded ? null : courseKey;
                    setExpandedCourseId(nextId);
                    if (nextId && !course.isBachelorProject && !slotsCache[courseKey]?.data) {
                      loadSlotsForCourse(courseKey);
                    }
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      const nextId = isExpanded ? null : courseKey;
                      setExpandedCourseId(nextId);
                      if (nextId && !course.isBachelorProject && !slotsCache[courseKey]?.data) {
                        loadSlotsForCourse(courseKey);
                      }
                    }
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 14, color: '#1e293b' }}>
                        {course.isBachelorProject ? 'Bachelor Project' : course.courseCode}
                      </strong>
                      {!course.isBachelorProject && (
                        <span className="badge" style={{ fontSize: 11, background: '#e2e8f0', color: '#334155' }}>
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
                    <div style={{ fontSize: 12, color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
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

                    {editable && !course.isMandatory && !course.isBachelorProject && (
                      <RemoveCourseFromDraftButton studentId={studentId} course={course} schedule={schedule}
                        busy={busy || Boolean(slotActionBusyId)} disabled={!availability.allowed}
                        onRemove={handleDropCourse} />
                    )}

                    <span style={{ color: '#64748b', display: 'flex', alignItems: 'center' }}>
                      {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </span>
                  </div>
                </div>

                {/* Expanded Slot Accordion Body */}
                {isExpanded && (
                  <div style={{ padding: 14, backgroundColor: '#ffffff' }}>
                    {course.isBachelorProject ? (
                      <p className="muted" style={{ margin: 0, fontSize: 13, fontStyle: 'italic' }}>
                        The bachelor project has no weekly lecture, tutorial or lab slots.
                      </p>
                    ) : cache?.loading ? (
                      <div style={{ padding: '16px 0', textAlign: 'center', color: '#64748b', fontSize: 13 }}>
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
                      <CourseSlotsAccordionList
                        slots={cache.data.slots}
                        assignedSlots={schedule.assignedSlots || []}
                        editable={editable}
                        busy={busy}
                        actionBusySlotId={slotActionBusyId}
                        onAssign={slot => handleAssignSlot(course, slot)}
                        onUnassign={slot => handleUnassignSlot(course, slot)}
                      />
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
            borderBottom: '1px solid #f1f5f9'
          }}>
            <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: '#475569', letterSpacing: '.03em' }}>
              {group.title} ({group.items.length})
            </span>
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

              return (
                <div
                  key={slotId}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 6,
                    border: isAssigned ? '2px solid #2563eb' : '1px solid #e2e8f0',
                    backgroundColor: isAssigned ? '#eff6ff' : '#ffffff',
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
                      <strong style={{ fontSize: 13, color: '#1e293b' }}>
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
                        disabled={isBusy || (!isAssigned && (isFull || hasClash))}
                        title={
                          isFull && !isAssigned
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
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 12, color: '#475569' }}>
                    <span>
                      📅 <strong>{slot.day}</strong> {slot.startTime}–{slot.endTime}
                    </span>
                    <span>📍 {slot.room || 'Location pending'}</span>
                    {slot.instructor && <span>👤 {slot.instructor}</span>}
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
  return (
    <div aria-label="Credit hours summary" style={{ margin: '12px 0 16px' }}>
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
        gap: 12
      }}>
        <div className="data-card" style={{ padding: '10px 14px', background: '#f8fafc' }}>
          <small style={{ color: '#64748b', fontWeight: 600, fontSize: 11, textTransform: 'uppercase' }}>Allowed (Base)</small>
          <div style={{ fontSize: 20, fontWeight: 700, color: '#1e293b', marginTop: 2 }} aria-label="Allowed credit hours">{base}</div>
        </div>
        <div className="data-card" style={{ padding: '10px 14px', background: '#f8fafc' }}>
          <small style={{ color: '#64748b', fontWeight: 600, fontSize: 11, textTransform: 'uppercase' }}>Approved Extra</small>
          <div style={{ fontSize: 20, fontWeight: 700, color: extra > 0 ? '#2563eb' : '#1e293b', marginTop: 2 }} aria-label="Approved extra credit hours">{extra}</div>
        </div>
        <div className="data-card" style={{ padding: '10px 14px', background: '#f8fafc' }}>
          <small style={{ color: '#64748b', fontWeight: 600, fontSize: 11, textTransform: 'uppercase' }}>Total Allowed</small>
          <div style={{ fontSize: 20, fontWeight: 700, color: '#1e293b', marginTop: 2 }} aria-label="Total allowed credit hours">{allowed}</div>
        </div>
        <div className="data-card" style={{ padding: '10px 14px', background: '#f8fafc' }}>
          <small style={{ color: '#64748b', fontWeight: 600, fontSize: 11, textTransform: 'uppercase' }}>Selected (Registered)</small>
          <div style={{ fontSize: 20, fontWeight: 700, color: '#1e293b', marginTop: 2 }} aria-label="Selected credit hours">{consumed}</div>
        </div>
        <div className="data-card" style={{ padding: '10px 14px', background: remaining === 0 ? '#fef2f2' : '#f0fdf4' }}>
          <small style={{ color: remaining === 0 ? '#b91c1c' : '#15803d', fontWeight: 600, fontSize: 11, textTransform: 'uppercase' }}>Remaining</small>
          <div style={{ fontSize: 20, fontWeight: 700, color: remaining === 0 ? '#b91c1c' : '#15803d', marginTop: 2 }} aria-label="Remaining credit hours">{remaining}</div>
        </div>
      </div>
      {extra > 0 && <p className="muted" style={{ marginTop: 6, fontSize: 12 }}>Base allowance: {base} hrs + {extra} approved extra hrs = {allowed} hrs total allowance.</p>}
      {consumed > allowed && <p className="form-error" role="alert" style={{ marginTop: 6 }}>This draft exceeds its current credit-hour allowance.</p>}
    </div>
  );
}

function DraftCoursePicker({ phase = 'mandatory', data, busy, error, onClose, onSave }) {
  const options = data.courseSelection;
  const isOther = phase === 'other';
  const [chosen, setChosen] = useState([]);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const candidates = isOther ? (options.otherItems || []) : (options.mandatoryItems || []);
  const pending = candidates.filter(row => chosen.includes(row.id) && !row.selected && row.eligible);
  const pendingHours = pending.reduce((sum, row) => sum + row.creditHours, 0);
  const consumed = Math.round((options.budget.consumedHours + pendingHours) * 1e6) / 1e6;
  const approvedCoverage = options.registeredApprovedCoverage + pending.reduce((sum, row) => sum + Math.min(row.creditHours, row.approvedExtraHours || 0), 0);
  const remainingMandatory = (options.mandatoryItems || []).filter(row => !row.selected).length;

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
    if (!pending.length || busy) return;
    const result = await onSave(pending.map(row => row.id), phase);
    if (!result) return;
    setChosen([]);
    setMessage(pending.length + ' course(s) added to registered courses.');
  }

  const filtered = candidates.filter(row => (row.code + ' ' + row.name).toLowerCase().includes(search.toLowerCase().trim()));
  const title = isOther ? 'Select eligible courses' : 'Select failed and unattended courses';
  const subtitle = isOther ? 'Register eligible term courses for this draft schedule.' : 'Register mandatory courses for this draft schedule.';
  const submitLabel = isOther ? (busy ? 'Saving…' : 'Add selected courses') : (busy ? 'Saving…' : 'Add selected mandatory courses');

  return <Modal title={title} subtitle={subtitle} onClose={onClose} busy={busy}>
    <form className="modal-body" style={{ padding: 24 }} onSubmit={save}>
      <CreditHoursSummary budget={options.budget} consumed={consumed} />
      <h3>{isOther ? 'Eligible non-mandatory courses' : 'Failed and unattended courses'}</h3>
      {!isOther && !options.mandatoryComplete && <p>{remainingMandatory} mandatory course(s) still need to be registered. Other courses remain locked unless an approved removal applies.</p>}
      {isOther && !options.mandatoryComplete && <p className="form-error" role="alert">All failed and unattended mandatory courses must be registered before adding other courses (or have an approved removal request).</p>}
      {options.removedMandatoryCount > 0 && <p className="muted">{options.removedMandatoryCount} course(s) excluded because removal was approved for this term.</p>}
      {options.budget.remainingHours === 0 && <p>No credit hours remain. Additional courses require approved, activated extra hours.</p>}
      <label>Search courses<input type="search" value={search} disabled={busy} onChange={event => setSearch(event.target.value)} placeholder="Course code or name" /></label>
      {!filtered.length ? <p>{isOther ? 'No eligible non-mandatory courses match this search or are available in this term.' : 'No failed or unattended courses match this search or require registration.'}</p> :
        <div className="table-scroll" style={{ maxHeight: 340, overflowY: 'auto', marginTop: 16 }}><table>
          <thead><tr><th><span className="sr-only">Select</span></th><th>Course</th><th>Name</th><th>Hours</th><th>Status</th></tr></thead>
          <tbody>{filtered.map(row => {
            const checked = row.selected || chosen.includes(row.id);
            const reason = disabledReason(row);
            return <tr key={row.id}>
              <td><input type="checkbox" aria-label={'Select ' + row.code} checked={checked}
                disabled={busy || row.selected || !row.eligible || (isOther && !options.mandatoryComplete) || (!checked && Boolean(reason))}
                onChange={event => setChosen(current => event.target.checked ? [...current, row.id] : current.filter(id => id !== row.id))} /></td>
              <td><strong>{row.code}</strong></td><td>{row.name}</td><td>{row.creditHours ?? 'Unavailable'}</td>
              <td>{row.selected ? 'Registered' : reason || (row.reasons?.length ? row.reasons.join(', ') : 'Eligible')}</td>
            </tr>;
          })}</tbody>
        </table></div>}
      {message && <p className="success-message" role="status">{message}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 12, marginTop: 20 }}>
        <button type="button" className="secondary" disabled={busy} onClick={onClose}>Close</button>
        <button type="submit" className="primary" disabled={busy || !pending.length || (isOther && !options.mandatoryComplete) || consumed > options.budget.allowedHours}>
          {submitLabel}
        </button>
      </div>
      <p className="muted">Hours update as you select courses. Saving registers the courses; lecture, tutorial and lab slots are assigned separately.</p>
    </form>
  </Modal>;
}

function CourseSlotsModal({ studentId, course, scheduleVersion, busy, onClose, onRefreshSchedule }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [activeComponent, setActiveComponent] = useState('lecture');
  const [actionBusy, setActionBusy] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  const courseId = course.courseId || course.id;

  const loadSlots = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getDraftCourseSlots(studentId, courseId);
      setData(res);
      if (res.course) {
        if (res.course.lectureHours > 0) setActiveComponent('lecture');
        else if (res.course.tutorialHours > 0) setActiveComponent('tutorial');
        else if (res.course.labHours > 0) setActiveComponent('lab');
      }
    } catch (err) {
      setError(errorMessage(err, 'Unable to load slots for this course.'));
    } finally {
      setLoading(false);
    }
  }, [studentId, courseId]);

  useEffect(() => {
    // Loading starts when the selected course changes; results arrive asynchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadSlots();
  }, [loadSlots]);

  async function handleAssign(slotId) {
    setActionBusy(true);
    setActionError('');
    setSuccessMsg('');
    try {
      await assignDraftSlots(studentId, courseId, [slotId], scheduleVersion);
      setSuccessMsg('Slot successfully assigned.');
      await onRefreshSchedule?.();
      await loadSlots();
    } catch (err) {
      setActionError(errorMessage(err, 'Failed to assign slot.'));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleChange(oldSlotId, newSlotId) {
    setActionBusy(true);
    setActionError('');
    setSuccessMsg('');
    try {
      await changeDraftSlot(studentId, oldSlotId, newSlotId, scheduleVersion);
      setSuccessMsg('Slot successfully changed.');
      await onRefreshSchedule?.();
      await loadSlots();
    } catch (err) {
      setActionError(errorMessage(err, 'Failed to change slot.'));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRemove(assignedSlotId) {
    setActionBusy(true);
    setActionError('');
    setSuccessMsg('');
    try {
      await removeDraftSlot(studentId, assignedSlotId, scheduleVersion);
      setSuccessMsg('Slot successfully removed.');
      await onRefreshSchedule?.();
      await loadSlots();
    } catch (err) {
      setActionError(errorMessage(err, 'Failed to remove slot.'));
    } finally {
      setActionBusy(false);
    }
  }

  const courseInfo = data?.course || course;
  const slots = (data?.slots || []).filter(s => s.componentType === activeComponent);
  const assignedForActive = (data?.assignedSlots || []).find(s => s.componentType === activeComponent);

  return (
    <Modal
      title={`Manage Slots — ${courseInfo.code || course.courseCode}`}
      subtitle={`${courseInfo.name || course.courseName} · Term Offerings`}
      onClose={onClose}
      busy={busy || actionBusy}
    >
      <div className="modal-body" style={{ padding: 24, minWidth: 500, maxWidth: 800 }}>
        {loading && <p>Loading available slots…</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {actionError && <p className="form-error" role="alert">{actionError}</p>}
        {successMsg && <p className="success-message" role="status">{successMsg}</p>}

        {data && (
          <>
            <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid var(--border-color, #ccc)', paddingBottom: 8, marginBottom: 16 }}>
              {['lecture', 'tutorial', 'lab'].map(comp => {
                const hours = courseInfo[`${comp}Hours`] || 0;
                const assigned = (data.assignedSlots || []).find(s => s.componentType === comp);
                return (
                  <button
                    key={comp}
                    type="button"
                    className={activeComponent === comp ? 'primary' : 'secondary'}
                    style={{ textTransform: 'capitalize', padding: '6px 14px' }}
                    onClick={() => { setActiveComponent(comp); setActionError(''); setSuccessMsg(''); }}
                  >
                    {comp} ({hours}h)
                    {assigned && ' ✓'}
                  </button>
                );
              })}
            </div>

            {assignedForActive ? (
              <div className="data-card" style={{ padding: 12, marginBottom: 16, background: 'var(--bg-subtle, #f8f9fa)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <strong>Currently Assigned {activeComponent.toUpperCase()}:</strong>{' '}
                    Group {assignedForActive.groupNumber}{assignedForActive.tutorialNumber ? ` · Num ${assignedForActive.tutorialNumber}` : ''} ({assignedForActive.day} {assignedForActive.startTime}–{assignedForActive.endTime}, {assignedForActive.room || 'Room TBA'})
                  </div>
                  <button
                    type="button"
                    className="secondary danger-text"
                    style={{ padding: '4px 10px', fontSize: 13 }}
                    disabled={actionBusy || busy}
                    onClick={() => handleRemove(assignedForActive._id || assignedForActive.slotId)}
                  >
                    Unassign Slot
                  </button>
                </div>
              </div>
            ) : (
              <p className="muted" style={{ marginBottom: 12 }}>
                No {activeComponent} slot assigned yet. Select one from the available offerings below.
              </p>
            )}

            {!slots.length ? (
              <p>No published {activeComponent} slots found for this course in the current term.</p>
            ) : (
              <div className="table-scroll" style={{ maxHeight: 320, overflowY: 'auto' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Group</th>
                      <th>Day & Time</th>
                      <th>Room</th>
                      <th>Capacity</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {slots.map(slot => {
                      const isAssigned = slot.isAssigned;
                      const isFull = slot.isFull;
                      const clash = slot.clash;

                      return (
                        <tr key={slot.id} style={{ background: isAssigned ? 'rgba(74, 222, 128, 0.1)' : undefined }}>
                          <td>
                            <strong>Group {slot.groupNumber}</strong>
                            {slot.tutorialNumber && <span className="muted"> (Num {slot.tutorialNumber})</span>}
                            {slot.major && slot.major !== 'Both' && <span className="badge muted" style={{ marginLeft: 6 }}>{slot.major}</span>}
                          </td>
                          <td>
                            {slot.day} {slot.startTime}–{slot.endTime}
                            {clash && (
                              <div className="form-error" style={{ fontSize: 12, marginTop: 2 }}>
                                Clash: {clash.courseCode} {clash.componentType} ({clash.day} {clash.startTime}–{clash.endTime})
                              </div>
                            )}
                          </td>
                          <td>{slot.room || 'TBA'}</td>
                          <td>
                            {isFull ? (
                              <span className="badge danger">Full (0 seats)</span>
                            ) : (
                              <span className="badge success">{slot.remainingCapacity} / {slot.maxCapacity} seats</span>
                            )}
                          </td>
                          <td>
                            {isAssigned ? (
                              <span className="badge primary">Assigned</span>
                            ) : assignedForActive ? (
                              <button
                                type="button"
                                className="secondary"
                                style={{ padding: '4px 8px', fontSize: 13 }}
                                disabled={actionBusy || isFull || Boolean(clash)}
                                onClick={() => handleChange(assignedForActive._id || assignedForActive.slotId, slot.id)}
                              >
                                Change to this slot
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="primary"
                                style={{ padding: '4px 8px', fontSize: 13 }}
                                disabled={actionBusy || isFull || Boolean(clash)}
                                onClick={() => handleAssign(slot.id)}
                              >
                                Assign
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 20 }}>
          <button type="button" className="secondary" disabled={actionBusy} onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}


function MandatoryRemovalForm({ data, busy, error, onSubmit }) {
  const [courseId, setCourseId] = useState('');
  const [category, setCategory] = useState('Makeup Eligibility');
  const [attempt, setAttempt] = useState('First Makeup');
  const [details, setDetails] = useState('');
  const [message, setMessage] = useState('');
  const requests = data.courseSelection.removalRequests || [];
  const candidates = data.courseSelection.mandatoryItems.filter(c => /^[a-f0-9]{24}$/i.test(c.id)
    && !requests.some(r => r.courseId === c.id && ['Pending', 'Approved'].includes(r.status)));
  const editable = data.availability.allowed && (!data.schedule || ['Draft', 'Reopened'].includes(data.schedule.status));
  async function submit(event) {
    event.preventDefault(); setMessage('');
    const result = await onSubmit({ courseId, reasonCategory: category, reasonDetails: details,
      ...(category === 'Makeup Eligibility' ? { makeupAttempt: attempt } : {}) });
    if (result) { setCourseId(''); setDetails(''); setMessage('Removal request sent to the coordinator. The course remains mandatory until approved.'); }
  }
  return <section className="data-card" style={{ padding: 24, marginBottom: 24 }} aria-label="Mandatory course removal">
    <h2>Request mandatory course removal</h2>
    <p>Request removal of a failed or unattended course. Pending and rejected requests do not remove the course or free its credit hours.</p>
    {candidates.length ? <form onSubmit={submit}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 16 }}>
        <label>Mandatory course<select aria-label="Mandatory course" required value={courseId} disabled={busy || !editable} onChange={e => setCourseId(e.target.value)}>
          <option value="">Select a failed or unattended course</option>{candidates.map(c => <option key={c.id} value={c.id}>{c.code} — {c.name} ({c.reasons.join(', ')})</option>)}
        </select></label>
        <label>Removal reason<select aria-label="Removal reason" value={category} disabled={busy || !editable} onChange={e => setCategory(e.target.value)}>
          <option>Makeup Eligibility</option><option>Deferral (&gt;157 hours)</option><option>Restricted Course Pair</option>
        </select></label>
        {category === 'Makeup Eligibility' && <label>Makeup attempt<select aria-label="Makeup attempt" value={attempt} disabled={busy || !editable} onChange={e => setAttempt(e.target.value)}><option>First Makeup</option><option>Second Makeup</option></select></label>}
      </div>
      {category === 'Makeup Eligibility' && <p className="muted">First makeup is available to all students. Second makeup requires one or two failed courses.</p>}
      {category === 'Deferral (>157 hours)' && <p className="muted">Deferral requires more than 157 completed credit hours.</p>}
      <label>Reason details<textarea aria-label="Reason details" required maxLength={2000} rows={3} value={details} disabled={busy || !editable} onChange={e => setDetails(e.target.value)} placeholder={category === 'Restricted Course Pair' ? 'Identify the restricted CS, Math or Physics pair and explain why deferral is needed.' : 'Explain why this mandatory designation should be removed.'} /></label>
      <button type="submit" className="primary" disabled={busy || !editable || !courseId || !details.trim()}>Send removal request</button>
    </form> : <p>No mandatory courses are available for a new request. Existing pending or approved requests are listed below.</p>}
    {message && <p role="status" className="success-message">{message}</p>}
    {error && <p role="alert" className="form-error">{error}</p>}
    {requests.length > 0 && <div className="table-scroll" style={{ marginTop: 20 }}><table><thead><tr><th>Course</th><th>Reason</th><th>Status</th><th>Coordinator response</th></tr></thead><tbody>{requests.map(r => <tr key={r.id}><td>{r.courseCode}</td><td>{r.reasonCategory}<p>{r.reasonDetails}</p></td><td>{r.status}</td><td>{r.responseNote || 'Awaiting decision'}</td></tr>)}</tbody></table></div>}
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
  const [advisorId, setAdvisorId] = useState('');
  const [status, setStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    getMandatoryRemovalRequests(controller.signal).then(result => { if (!controller.signal.aborted) { setRequests(result.requests); setAdvisors(result.advisors || []); } })
      .catch(e => { if (!controller.signal.aborted) setError(errorMessage(e, 'Unable to load removal requests.')); });
    return () => controller.abort();
  }, [revision]);
  const selected = requests?.find(r => r.id === selectedId);
  const invalidDates = dateFrom && dateTo && dateFrom > dateTo;
  const query = search.trim().toLowerCase();
  const filteredRequests = (requests || []).filter(r => {
    const created = new Date(r.createdAt);
    const submitted = [created.getFullYear(), String(created.getMonth() + 1).padStart(2, '0'), String(created.getDate()).padStart(2, '0')].join('-');
    return !invalidDates && (!query || [r.universityId, r.courseCode, r.advisorName, r.advisorEmail].some(value => String(value || '').toLowerCase().includes(query)))
      && (!advisorId || r.advisorId === advisorId) && (!status || r.status === status)
      && (!dateFrom || submitted >= dateFrom) && (!dateTo || submitted <= dateTo);
  });
  function clearFilters() { setSearch(''); setAdvisorId(''); setStatus(''); setDateFrom(''); setDateTo(''); }
  async function decide(decision) {
    if (!selected || busy || !note.trim()) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await reviewMandatoryRemoval(selected.id, { decision, responseNote: note, expectedVersion: selected.version });
      setRequests(result.requests); setAdvisors(result.advisors || []); setSelectedId(null); setNote(''); setNotice('Removal request ' + decision.toLowerCase() + '.');
    } catch (e) { setError(errorMessage(e, 'Unable to review the request.')); setRevision(value => value + 1); }
    finally { setBusy(false); }
  }
  return <div className="page-container" style={{ padding: 24 }}>
    <div className="page-heading"><div><p className="eyebrow">ADVISING MANAGEMENT</p><h1>Mandatory course removal requests</h1><p>Review advisor requests to remove failed or unattended mandatory courses.</p></div><button className="secondary" type="button" disabled={busy} onClick={() => { setSelectedId(null); setError(''); setRevision(r => r + 1); }}>Refresh requests</button></div>
    {notice && <p className="success-message" role="status">{notice}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <section className="data-card" aria-label="Removal request search and filters" style={{ padding: 24, marginBottom: 24 }}>
      <label>Search removal requests<input type="search" aria-label="Search removal requests" value={search} onChange={e => setSearch(e.target.value)} placeholder="Student ID, course code, advisor name or GUC email" /></label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 16, marginTop: 16 }}>
        <label>Advisor<select aria-label="Filter by advisor" value={advisorId} onChange={e => setAdvisorId(e.target.value)}><option value="">All advisors</option>{advisors.map(a => <option key={a.id} value={a.id}>{a.fullName}</option>)}</select></label>
        <label>Request status<select aria-label="Request status" value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option><option>Pending</option><option>Approved</option><option>Rejected</option></select></label>
        <label>Submitted from<input type="date" aria-label="Submitted from" value={dateFrom} max={dateTo || undefined} onChange={e => setDateFrom(e.target.value)} /></label>
        <label>Submitted to<input type="date" aria-label="Submitted to" value={dateTo} min={dateFrom || undefined} onChange={e => setDateTo(e.target.value)} /></label>
      </div>
      {invalidDates && <p className="form-error" role="alert">The submission start date must be on or before the end date.</p>}
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginTop: 16 }}><p role="status">{requests ? filteredRequests.length + ' of ' + requests.length + ' requests' : 'Loading requests…'}</p><button type="button" className="secondary" onClick={clearFilters}>Clear filters</button></div>
    </section>
    {!requests ? <ResourceState loading={!error} error={error} retry={() => setRevision(r => r + 1)} /> : <section className="data-card">
      {filteredRequests.length ? <div className="table-scroll"><table><thead><tr><th>Student</th><th>Course</th><th>Advisor</th><th>Academic term</th><th>Submitted</th><th>Status</th><th>Action</th></tr></thead><tbody>{filteredRequests.map(r => <tr key={r.id}>
        <td>{r.studentName}<p className="muted">{r.universityId || 'No student ID'}</p></td><td>{r.courseCode}<p>{r.courseName}</p></td><td>{r.advisorName}<p className="muted">{r.advisorEmail}</p></td><td>{r.termName}</td><td>{new Date(r.createdAt).toLocaleString()}</td><td>{r.status}</td><td><button type="button" className="secondary" disabled={busy} onClick={() => { setSelectedId(r.id); setNote(''); setError(''); }}>View request</button></td>
      </tr>)}</tbody></table></div> : <p style={{ padding: 24 }}>{requests.length ? 'No removal requests match your search and filters.' : 'No mandatory-course removal requests have been submitted.'}</p>}
    </section>}
    {selected && <RemovalRequestDialog selected={selected} busy={busy} error={error} note={note} onNote={setNote} onClose={() => setSelectedId(null)} onDecision={decide} />}
  </div>;
}


function RemovalRequestDialog({ selected, busy, error, note, onNote, onClose, onDecision }) {
  return <Modal title="Mandatory course removal request" onClose={onClose} busy={busy}>
      <div style={{ padding: 24 }}><h3>{selected.studentName} · {selected.courseCode}</h3><p>Student ID: {selected.universityId || 'Not recorded'}</p><p>{selected.courseName} · {selected.creditHours} credit hours</p><p>{selected.termName} · Submitted {new Date(selected.createdAt).toLocaleString()}</p><p>Requested by {selected.advisorName} ({selected.advisorEmail})</p><h3>{selected.reasonCategory}</h3><p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{selected.reasonDetails}</p><p>Status: {selected.status}</p>
        {selected.status === 'Pending' ? <><p>Approval removes this course from the mandatory list and its unprocessed draft, including assigned slots. Rejection leaves it mandatory.</p><label>Coordinator response note<textarea aria-label="Coordinator response note" rows={3} required maxLength={2000} disabled={busy} value={note} onChange={e => onNote(e.target.value)} /></label><div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 16 }}><button type="button" className="secondary" disabled={busy || !note.trim()} onClick={() => onDecision('Rejected')}>Reject request</button><button type="button" className="primary" disabled={busy || !note.trim()} onClick={() => onDecision('Approved')}>Approve removal</button></div></> : <><h3>Coordinator response</h3><p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{selected.responseNote}</p><p>{selected.reviewer} · {selected.reviewedAt ? new Date(selected.reviewedAt).toLocaleString() : ''}</p></>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    </Modal>;
}
