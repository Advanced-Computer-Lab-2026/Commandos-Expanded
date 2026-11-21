import TableDetailRow from '../layout/TableDetailRow';
import PortalSelect from '../common/PortalSelect';
import { useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { OFFERING_PERIODS } from '../../utils/offeringPeriods';
import { offeringMajorLabel } from '../../utils/offeringValidation';
import Modal from './Modal';

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const TYPE_LABELS = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };
const typeLabel = type => TYPE_LABELS[type] || type;
// "1st (8:15-9:45)" -> ["1st", "8:15–9:45"]
const periodParts = label => { const match = /^(\S+)\s*\((.+)\)$/.exec(label); return match ? [match[1], match[2].replace('-', '–')] : [label, '']; };
// Preserve the existing period grouping; actual slot times remain visible.
function periodIndex(time = '00:00') {
  const [h, m] = time.split(':').map(Number);
  const minutes = h * 60 + m;
  const index = [585, 690, 795, 915].findIndex(end => minutes <= end);
  return index === -1 ? 4 : index;
}
function SlotSummary({ item, isEditMode, selectedSlots, onDragStart, onEdit, onSelect, onInspect }) {
  const { offering, slot, slotIdx } = item;
  const key = `${offering._id}-${slotIdx}`;
  const assigned = slot.assignedStudentCount || 0;
  const exact = !OFFERING_PERIODS.some(period => period.s === slot.startTime && period.e === slot.endTime);
  return <article className={`planning-slot planning-slot-${slot.componentType}${selectedSlots?.has(key) ? ' is-selected' : ''}`} draggable={isEditMode} onDragStart={event => onDragStart(event, offering._id, slotIdx)}>
    <button type="button" className="planning-slot-summary" onClick={() => onInspect(item)} aria-label={`View ${offering.course?.code} ${slot.componentType} group ${slot.groupNumber}, ${slot.day} ${slot.startTime}`}>
      <span className="planning-slot-head"><strong>{offering.course?.code}</strong><span className="planning-slot-type">{typeLabel(slot.componentType)} · G{slot.groupNumber || '—'}</span></span>
      <span className="planning-slot-location"><span title={slot.room}>{slot.room || 'Room not set'}</span><small>{slot.remainingCapacity ?? slot.maxCapacity - assigned}/{slot.maxCapacity} free</small></span>
      <span className="planning-slot-meta"><span className={`planning-slot-state ${offering.isPublished ? 'is-published' : 'is-draft'}`}>{offering.isPublished ? 'Published' : 'Unpublished'}</span>{exact && <span title="Exact time differs from the period heading">{slot.startTime}–{slot.endTime}*</span>}</span>
    </button>
    {isEditMode && <div className="planning-slot-actions"><button type="button" className="text-button" onClick={() => onEdit(offering._id, slotIdx, slot)}>Edit slot</button><label><input type="checkbox" checked={selectedSlots.has(key)} disabled={assigned > 0} onChange={() => onSelect(offering._id, slotIdx)} />Select<span className="sr-only"> {offering.course?.code} {slot.componentType} group {slot.groupNumber} for deletion{assigned > 0 ? ' (assigned students prevent deletion)' : ''}</span></label></div>}
  </article>;
}
export default function OfferingPlanningGrid({ offerings, ...actions }) {
  const [inspected, setInspected] = useState(null);
  const [cellView, setCellView] = useState(null);
  const [dropTarget, setDropTarget] = useState('');
  const [day, setDay] = useState('Saturday');
  const items = offerings.flatMap(offering => (offering.slots || []).map((slot, slotIdx) => ({ offering, slot, slotIdx })));
  const selected = inspected && items.find(item => item.offering._id === inspected.offering._id && (inspected.slot._id ? item.slot._id === inspected.slot._id : item.slot === inspected.slot));
  const cellItems = cellView ? items.filter(item => item.slot.day === cellView.day && periodIndex(item.slot.startTime) === cellView.index) : [];
  return <>
    <p className="planning-help">Select a slot for full details. * Exact times differ from the period heading.{actions.isEditMode ? ' Drag to move a slot, or use Edit slot to change its day and time with the keyboard. Changes are saved only when you confirm.' : ' Open a busy period to inspect all its sessions.'}</p>
    <div className="planning-legend" aria-hidden="true"><span className="is-lecture">Lecture</span><span className="is-tutorial">Tutorial</span><span className="is-lab">Lab</span></div>
    <label className="planning-day-select">Day agenda<PortalSelect label="Day agenda" value={day} onChange={event => setDay(event.target.value)}>{DAYS.map(value => <option key={value}>{value}</option>)}</PortalSelect></label>
    <section className="planning-day-agenda" aria-label={`${day} agenda`}>{items.filter(item => item.slot.day === day).map(item => <SlotSummary key={`${item.offering._id}-${item.slotIdx}`} item={item} {...actions} onInspect={setInspected} />)}{!items.some(item => item.slot.day === day) && <p>Day off · No sessions on {day}.</p>}</section>
    <div className="table-scroll planning-grid-scroll" tabIndex={0} role="region" aria-label="Weekly offering plan">
      <table className="planning-grid"><caption className="sr-only">Course offering weekly plan</caption><thead><tr><th scope="col">Day</th>{OFFERING_PERIODS.map(period => { const [ordinal, times] = periodParts(period.label); return <th scope="col" key={period.label} aria-label={period.label}><span className="planning-period">{ordinal}</span><span className="planning-period-times">{times}</span></th>; })}</tr></thead>
        <tbody>{DAYS.map(day => <TableDetailRow key={day}><th scope="row">{day}</th>{OFFERING_PERIODS.map((period, index) => {
          const cell = items.filter(item => item.slot.day === day && periodIndex(item.slot.startTime) === index);
          const summary = item => <SlotSummary key={`${item.offering._id}-${item.slotIdx}`} item={item} {...actions} onInspect={setInspected} />;
          const cellKey = `${day}:${index}`;
          return <td key={period.label} className={`${actions.isEditMode ? 'is-droppable' : ''}${dropTarget === cellKey ? ' is-drop-target' : ''}`.trim()}
            onDragOver={actions.isEditMode ? actions.onDragOver : undefined} onDragEnter={actions.isEditMode ? () => setDropTarget(cellKey) : undefined}
            onDragLeave={actions.isEditMode ? event => { if (!event.currentTarget.contains(event.relatedTarget)) setDropTarget(''); } : undefined}
            onDrop={actions.isEditMode ? event => { setDropTarget(''); actions.onDrop(event, day, index); } : undefined}>
            {cell.slice(0, 1).map(summary)}{cell.length > 1 && <button type="button" className="planning-more" onClick={() => { setCellView({ day, index }); setInspected(null); }}>+{cell.length - 1} more {cell.length - 1 === 1 ? 'session' : 'sessions'}<span className="sr-only"> in {day}, {period.label}</span></button>}
          </td>;
        })}</TableDetailRow>)}</tbody></table>
    </div>
    {cellView && <Modal variant="sheet" title={`${cellView.day} · ${OFFERING_PERIODS[cellView.index].label}`} subtitle="All sessions in this period" onClose={() => setCellView(null)} showClose={false}>
      <div className="popup-form">
        <div className="popup-hero">
          <span className="popup-hero-badge" aria-hidden="true"><CalendarClock size={22} /></span>
          <div><strong>{cellView.day}</strong><span>{OFFERING_PERIODS[cellView.index].label}</span></div>
          <span className="popup-hero-pill">{cellItems.length} {cellItems.length === 1 ? 'session' : 'sessions'}</span>
        </div>
        <div className="popup-fields"><section className="popup-card"><h3>Sessions</h3>
          <div className="planning-slot-list">{cellItems.map(item => <SlotSummary key={`${item.offering._id}-${item.slotIdx}`} item={item} {...actions} onInspect={value => { setInspected(value); setCellView(null); }} />)}</div>
        </section></div>
        <footer className="modal-actions"><button type="button" className="secondary" onClick={() => setCellView(null)}>Close</button></footer>
      </div>
    </Modal>}
    {selected && <Modal variant="sheet" title={`${selected.offering.course?.code} · ${typeLabel(selected.slot.componentType)}`} subtitle={selected.offering.course?.name} onClose={() => setInspected(null)} showClose={false}>
      <div className="popup-form">
        <div className="popup-hero">
          <span className="popup-hero-badge" aria-hidden="true"><CalendarClock size={22} /></span>
          <div><strong>{selected.offering.course?.code} · {typeLabel(selected.slot.componentType)}</strong><span>{selected.offering.course?.name}</span></div>
          <span className="popup-hero-pill">{selected.offering.isPublished ? 'Published' : 'Unpublished'}</span>
        </div>
        <div className="popup-fields">
          <section className="popup-card"><h3>When and where</h3>
            <dl className="popup-facts">
              <div><dt>When</dt><dd>{selected.slot.day} · {selected.slot.startTime}–{selected.slot.endTime}</dd></div>
              <div><dt>Room</dt><dd>{selected.slot.room ?? 'Not recorded'}</dd></div>
              <div><dt>Instructor</dt><dd>{selected.slot.instructor || 'None assigned'}</dd></div>
              <div><dt>Term</dt><dd>{selected.offering.term?.name || `${selected.offering.season} ${selected.offering.academicYear}`}</dd></div>
            </dl>
          </section>
          <section className="popup-card"><h3>Group and eligibility</h3>
            <dl className="popup-facts">
              <div><dt>Major</dt><dd>{offeringMajorLabel(selected.slot.major || 'Both')}</dd></div>
              <div><dt>Group</dt><dd>{selected.slot.groupNumber ?? 'Not recorded'}</dd></div>
              <div><dt>Tutorial</dt><dd>{selected.slot.componentType === 'lecture' ? 'Not applicable' : (selected.slot.tutorialNumber ?? 'Not recorded')}</dd></div>
              <div className="is-wide"><dt>Eligible groups</dt><dd>{(selected.offering.eligibleMajorGroups || []).map(g => `${offeringMajorLabel(g.major)} · Semester ${g.semester}`).join(', ') || 'None configured'}</dd></div>
            </dl>
          </section>
          <section className="popup-card"><h3>Capacity</h3>
            <dl className="popup-stats is-three">
              <div><dd>{selected.slot.maxCapacity ?? '—'}</dd><dt>Maximum</dt></div>
              <div><dd>{selected.slot.assignedStudentCount || 0}</dd><dt>Assigned</dt></div>
              <div className="is-total"><dd>{selected.slot.remainingCapacity ?? selected.slot.maxCapacity - (selected.slot.assignedStudentCount || 0)}</dd><dt>Remaining</dt></div>
            </dl>
          </section>
        </div>
        <footer className="modal-actions"><button type="button" className="secondary" onClick={() => setInspected(null)}>Close</button>
          {actions.isEditMode && <button type="button" className="primary" onClick={() => { actions.onEdit(selected.offering._id, selected.slotIdx, selected.slot); setInspected(null); }}>Edit this slot</button>}</footer>
      </div>
    </Modal>}
  </>;
}
