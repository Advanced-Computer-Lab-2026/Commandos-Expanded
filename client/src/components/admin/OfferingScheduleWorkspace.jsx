import { useEffect, useId, useRef, useState } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import PortalSelect from '../common/PortalSelect';
import ConfirmDialog from '../layout/ConfirmDialog';
import SlotMajorSelect from './SlotMajorSelect';
import SlotTimeSelect from './SlotTimeSelect';
import { OFFERING_PERIODS } from '../../utils/offeringPeriods';
import { defaultSlotMajor } from '../../utils/slotMajor';
import { slotKey, replaceEditedSlot } from '../../utils/offeringSlots';
import { offeringSlotDetailsError } from '../../utils/offeringValidation';
import { offeringSlotConflictError } from '../../utils/offeringConflicts';
import { proposedMove } from '../../utils/offeringWorkspace';
import './offeringScheduleWorkspace.css';
import PeriodTimetable from '../schedule/PeriodTimetable';

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const TYPES = ['lecture', 'tutorial', 'lab'];
const title = value => value[0].toUpperCase() + value.slice(1);
const sessionLabel = slot => `${title(slot.componentType)}${slot.componentType === 'lecture' ? '' : ` ${slot.tutorialNumber || 'Not set'}`} · Group ${slot.groupNumber}`;

export default function OfferingScheduleWorkspace({ course, formData, setFormData, allTermSlots, disabled, saveStatus }) {
  const [types, setTypes] = useState(TYPES);
  const [editor, setEditor] = useState(null);
  const [move, setMove] = useState(null);
  const [slotToRemove, setSlotToRemove] = useState(null);
  const [error, setError] = useState('');
  const headingId = useId();
  const panelRef = useRef(null), triggerRef = useRef(null);
  const editingSlot = editor?.mode === 'edit' ? formData.slots.find(slot => slotKey(slot) === editor.key) : null;
  const draft = editor?.mode === 'add' ? editor.draft : editingSlot;
  const validation = draft ? offeringSlotDetailsError(draft, course, formData.eligibleMajorGroups) : '';
  const proposedSlots = draft ? editor.mode === 'add' ? [...formData.slots, draft] : replaceEditedSlot(formData.slots, draft) : formData.slots;
  const conflict = offeringSlotConflictError(proposedSlots, allTermSlots, formData.eligibleMajorGroups);
  const issue = validation || conflict;
  // A submitted add form must describe its current values, not an earlier attempt.
  const currentError = editor?.mode === 'add' && error
    ? issue || (!draft?.instructor?.trim() ? 'Select an instructor.' : '')
    : error;

  const editorMode = editor?.mode, editorKey = editor?.key;
  useEffect(() => { if (editorMode) panelRef.current?.querySelector('button')?.focus(); }, [editorMode, editorKey]);
  const close = () => { setEditor(null); setError(''); triggerRef.current?.focus(); };
  const open = (next, trigger) => { triggerRef.current = trigger || document.activeElement; setError(''); setEditor(next); };
  const add = (day = 'Saturday', startTime = '08:15', trigger) => {
    const componentType = TYPES.find(type => course?.[`${type}Hours`] > 0);
    if (!componentType) { setError('This course has no taught components.'); return; }
    const period = OFFERING_PERIODS.find(item => item.s === startTime) || OFFERING_PERIODS[0];
    open({ mode:'add', draft:{ _clientKey:crypto.randomUUID(), componentType, major:defaultSlotMajor(formData.eligibleMajorGroups), groupNumber:'', tutorialNumber:'', day, startTime:period.s, endTime:period.e, room:'', instructor:'', maxCapacity:componentType === 'lecture' ? 50 : 25, assignedStudentCount:0 } }, trigger);
  };
  const change = values => {
    if (disabled) return;
    setError('');
    if (editor.mode === 'add') setEditor(previous => ({ ...previous, draft:{ ...previous.draft, ...values } }));
    else setFormData(previous => ({ ...previous, slots:replaceEditedSlot(previous.slots, { ...draft, ...values }) }));
  };
  const commitAdd = () => {
    if (disabled) return;
    if (issue || !draft.instructor.trim()) { setError(issue || 'Select an instructor.'); return; }
    setFormData(previous => ({ ...previous, slots:[...previous.slots, { ...draft, remainingCapacity:draft.maxCapacity }] }));
    setTypes(previous => previous.includes(draft.componentType) ? previous : [...previous, draft.componentType]);
    close();
  };
  const remove = () => {
    if (disabled || !editingSlot || (editingSlot.assignedStudentCount || 0) > 0) return;
    setSlotToRemove({ key:editor.key, slot:{ ...editingSlot } });
  };
  const drop = (event, day, index) => {
    event.preventDefault();
    if (disabled) return;
    const key = event.dataTransfer.getData('application/x-offering-slot');
    const original = formData.slots.find(slot => slotKey(slot) === key);
    if (!original) return;
    const next = proposedMove(original, day, index);
    if (!next) return;
    const updated = replaceEditedSlot(formData.slots, next);
    const failure = offeringSlotDetailsError(next, course, formData.eligibleMajorGroups) || offeringSlotConflictError(updated, allTermSlots, formData.eligibleMajorGroups);
    if (failure) { setError(failure); return; }
    setMove({ original, next });
  };

  return <div className="offering-schedule-workspace">
    {slotToRemove && <ConfirmDialog title="Remove slot?" description={`${course?.code} · ${sessionLabel(slotToRemove.slot)} · ${slotToRemove.slot.day} ${slotToRemove.slot.startTime}–${slotToRemove.slot.endTime}. Removing this slot saves the change automatically.`} confirmLabel="Remove slot" destructive busy={disabled} onClose={() => setSlotToRemove(null)} onConfirm={() => {
      if (disabled) return;
      const current = formData.slots.find(slot => slotKey(slot) === slotToRemove.key);
      if (!current || JSON.stringify(current) !== JSON.stringify(slotToRemove.slot) || (current.assignedStudentCount || 0) > 0) {
        setError('This slot changed. Select it again before removing it.'); setSlotToRemove(null); return;
      }
      setFormData(previous => ({ ...previous, slots:previous.slots.filter(slot => slotKey(slot) !== slotToRemove.key) }));
      setSlotToRemove(null); close();
    }} />}
    <div className="offering-schedule-toolbar">
      <div className="offering-session-filters" role="group" aria-label="Session types">
        {TYPES.map(type => <button key={type} type="button" aria-pressed={types.includes(type)} onClick={() => setTypes(previous => previous.includes(type) ? previous.filter(item => item !== type) : [...previous, type])}><span className={`offering-session-dot is-${type}`} />{title(type)}</button>)}
      </div>
      <button className="primary" type="button" onClick={event => add(undefined, undefined, event.currentTarget)}><Plus size={18} />Add Slot</button>
      <p className="offering-autosave-status" role="status">{saveStatus}</p>
    </div>
    {error && !editor && <p className="form-error" role="alert">{error}</p>}
    <div className="offering-calendar-stage">
      <PeriodTimetable label="Course offering timetable" tableClassName="offering-calendar" scrollClassName="offering-calendar-scroll"
        slots={formData.slots.filter(slot => types.includes(slot.componentType))}
        getCellProps={(day, period, index) => ({ onDragOver:event => { if (!disabled) event.preventDefault(); }, onDrop:event => drop(event, day, index) })}
        renderCellStart={(day, period) => <button type="button" className="offering-calendar-add" aria-label={`Add slot on ${day} at ${period.s}`} onClick={event => add(day, period.s, event.currentTarget)}><Plus size={18} /></button>}
        renderSlot={slot => <button type="button" className={`period-session offering-session is-${slot.componentType}${editor?.key === slotKey(slot) ? ' is-selected' : ''}`} aria-label={`Edit ${sessionLabel(slot)}, ${slot.day} ${slot.startTime}`} aria-pressed={editor?.key === slotKey(slot)} draggable={!disabled} onDragStart={event => { if (disabled) { event.preventDefault(); return; } event.dataTransfer.setData('application/x-offering-slot', slotKey(slot)); event.dataTransfer.effectAllowed = 'move'; }} onClick={event => open({ mode:'edit', key:slotKey(slot) }, event.currentTarget)}>
          <strong>{sessionLabel(slot)}</strong><span>{slot.startTime}–{slot.endTime}</span><span>{slot.instructor || 'No instructor assigned'}</span><span>{slot.room || 'Room not set'}</span><span className="offering-session-major">{slot.major === 'CS' ? 'MET' : slot.major === 'Both' ? 'MET and DMET' : slot.major}</span>
        </button>}
      />
      {editor && draft && <section className="offering-slot-drawer" aria-labelledby={headingId} ref={panelRef} onKeyDown={event => { if (event.key === 'Escape' && !disabled && !event.defaultPrevented) { event.stopPropagation(); close(); } }}>
        <header><div><h2 id={headingId}>{editor.mode === 'add' ? 'Add slot' : `Edit ${draft.componentType}`}</h2><p>{course?.code}{editor.mode === 'edit' ? ` · ${sessionLabel(draft)}` : ''}</p></div><button type="button" className="text-button" aria-label="Close slot editor" onClick={close}><X size={22} /></button></header>
        <div className="offering-slot-fields">
          <SlotMajorSelect groups={formData.eligibleMajorGroups} value={draft.major} onChange={major => change({ major })} />
          <label>Slot type<PortalSelect label="Slot type" value={draft.componentType} onChange={event => change({ componentType:event.target.value })}>{TYPES.filter(type => course?.[`${type}Hours`] > 0).map(type => <option key={type} value={type}>{title(type)}</option>)}</PortalSelect></label>
          <label>Group number<input value={draft.groupNumber} required onChange={event => change({ groupNumber:event.target.value })} /></label>
          {draft.componentType !== 'lecture' && <label>Tutorial number<input value={draft.tutorialNumber || ''} required onChange={event => change({ tutorialNumber:event.target.value })} /></label>}
          <label>Day<PortalSelect label="Day" value={draft.day} onChange={event => change({ day:event.target.value })}>{DAYS.map(day => <option key={day}>{day}</option>)}</PortalSelect></label>
          <SlotTimeSelect slot={draft} onChange={change} />
          <label className="offering-slot-field-wide">Instructor<PortalSelect label="Instructor" value={draft.instructor} onChange={event => change({ instructor:event.target.value })}><option value="">Select an instructor</option>{draft.instructor && !formData.assignedInstructors.some(item => (item.fullName || item.name) === draft.instructor && (draft.componentType === 'lecture' ? item.role === 'Lecturer' : item.role !== 'Lecturer')) && <option value={draft.instructor} disabled>{draft.instructor} (current assignment)</option>}{formData.assignedInstructors.filter(item => draft.componentType === 'lecture' ? item.role === 'Lecturer' : item.role !== 'Lecturer').map(item => <option key={item._id} value={item.fullName || item.name}>{item.fullName || item.name}</option>)}</PortalSelect></label>
          <label className="offering-slot-field-wide">Room<input value={draft.room} required onChange={event => change({ room:event.target.value })} /></label>
          <label className="offering-slot-field-wide">Capacity<input type="number" min={Math.max(1, draft.assignedStudentCount || 0)} value={draft.maxCapacity ?? ''} onChange={event => change({ maxCapacity:event.target.value === '' ? '' : Number(event.target.value) })} /></label>
        </div>
        <p className="help">Assigned students: {draft.assignedStudentCount || 0} · Remaining: {Math.max(0, (draft.maxCapacity || 0) - (draft.assignedStudentCount || 0))}</p>
        {(currentError || (editor.mode === 'edit' && issue)) ? <p className="form-error" role="alert">{currentError || issue}</p> : !issue && <p className="offering-slot-valid"><Check size={18} />No timetable conflicts</p>}
        <footer><span>Changes save automatically</span>{editor.mode === 'add' ? <button className="primary" type="button" onClick={commitAdd}><Plus size={18} />Add slot</button> : <button className="secondary offering-slot-remove" type="button" disabled={(draft.assignedStudentCount || 0) > 0} onClick={remove}><Trash2 size={18} />Remove slot</button>}</footer>
        {editor.mode === 'edit' && (draft.assignedStudentCount || 0) > 0 && <p className="help">Move assigned students before removing this slot. Schedule and template references are also checked when saving.</p>}
      </section>}
    </div>
    {move && <ConfirmDialog title="Review session move" description={`${move.original.day} ${move.original.startTime}–${move.original.endTime} → ${move.next.day} ${move.next.startTime}–${move.next.endTime}. Applying this move saves the change automatically.`} confirmLabel="Apply move" onClose={() => setMove(null)} onConfirm={() => {
      if (disabled) return;
      const current = formData.slots.find(slot => slotKey(slot) === slotKey(move.original));
      if (!current || JSON.stringify(current) !== JSON.stringify(move.original)) { setError('This slot changed. Select it again before moving it.'); setMove(null); return; }
      const nextSlots = replaceEditedSlot(formData.slots, move.next);
      const failure = offeringSlotConflictError(nextSlots, allTermSlots, formData.eligibleMajorGroups);
      if (failure) setError(failure); else setFormData(previous => ({ ...previous, slots:replaceEditedSlot(previous.slots, move.next) }));
      setMove(null);
    }} />}
  </div>;
}
