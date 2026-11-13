import PortalSelect from '../common/PortalSelect';
import { useState } from 'react';
import { OFFERING_PERIODS } from '../../utils/offeringPeriods';
import { offeringMajorLabel } from '../../utils/offeringValidation';
import RecordInspector from '../layout/RecordInspector';

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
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
  return <article className={`planning-slot planning-slot-${slot.componentType}`} draggable={isEditMode} onDragStart={event => onDragStart(event, offering._id, slotIdx)}>
    <button type="button" className="planning-slot-summary" onClick={() => onInspect(item)} aria-label={`View ${offering.course?.code} ${slot.componentType} group ${slot.groupNumber}, ${slot.day} ${slot.startTime}`}>
      <strong>{offering.course?.code} · {slot.componentType} G{slot.groupNumber || '—'}</strong>
      <span className="planning-slot-location"><span title={slot.room}>{slot.room || 'Room not set'}</span><small>{slot.remainingCapacity ?? slot.maxCapacity - assigned}/{slot.maxCapacity} free</small></span>
      <span className="planning-slot-meta">{offering.isPublished ? 'Published' : 'Unpublished'}{!OFFERING_PERIODS.some(period => period.s === slot.startTime && period.e === slot.endTime) && ` · ${slot.startTime}–${slot.endTime}*`}</span>
    </button>
    {isEditMode && <div className="planning-slot-actions"><button type="button" className="text-button" onClick={() => onEdit(offering._id, slotIdx, slot)}>Edit slot</button><label><input type="checkbox" checked={selectedSlots.has(key)} disabled={assigned > 0} onChange={() => onSelect(offering._id, slotIdx)} />Select<span className="sr-only"> {offering.course?.code} {slot.componentType} group {slot.groupNumber} for deletion{assigned > 0 ? ' (assigned students prevent deletion)' : ''}</span></label></div>}
  </article>;
}
export default function OfferingPlanningGrid({ offerings, ...actions }) {
  const [inspected, setInspected] = useState(null);
  const [cellView, setCellView] = useState(null);
  const [day, setDay] = useState('Saturday');
  const items = offerings.flatMap(offering => (offering.slots || []).map((slot, slotIdx) => ({ offering, slot, slotIdx })));
  const selected = inspected && items.find(item => item.offering._id === inspected.offering._id && (inspected.slot._id ? item.slot._id === inspected.slot._id : item.slot === inspected.slot));
  return <>
    <p className="planning-help">Select a slot for full details. * Exact times differ from the period heading.{actions.isEditMode ? ' Drag to move a slot, or use Edit slot to change its day and time with the keyboard. Changes are saved only when you confirm.' : ' Open a busy period to inspect all its sessions.'}</p>
    <label className="planning-day-select">Day agenda<PortalSelect label="Day agenda" value={day} onChange={event => setDay(event.target.value)}>{DAYS.map(value => <option key={value}>{value}</option>)}</PortalSelect></label>
    <section className="planning-day-agenda" aria-label={`${day} agenda`}>{items.filter(item => item.slot.day === day).map(item => <SlotSummary key={`${item.offering._id}-${item.slotIdx}`} item={item} {...actions} onInspect={setInspected} />)}{!items.some(item => item.slot.day === day) && <p>Day off · No sessions on {day}.</p>}</section>
    <div className="table-scroll planning-grid-scroll" tabIndex={0} role="region" aria-label="Weekly offering plan, scroll horizontally for later periods">
      <table className="planning-grid"><caption className="sr-only">Course offering weekly plan</caption><thead><tr><th scope="col">Day</th>{OFFERING_PERIODS.map(period => <th scope="col" key={period.label}>{period.label}</th>)}</tr></thead>
        <tbody>{DAYS.map(day => <tr key={day}><th scope="row">{day}</th>{OFFERING_PERIODS.map((period, index) => {
          const cell = items.filter(item => item.slot.day === day && periodIndex(item.slot.startTime) === index);
          const summary = item => <SlotSummary key={`${item.offering._id}-${item.slotIdx}`} item={item} {...actions} onInspect={setInspected} />;
          return <td key={period.label} onDragOver={actions.isEditMode ? actions.onDragOver : undefined} onDrop={actions.isEditMode ? event => actions.onDrop(event, day, index) : undefined}>
            {cell.slice(0, 1).map(summary)}{cell.length > 1 && <button type="button" className="text-button planning-more" onClick={() => { setCellView({ day, index }); setInspected(null); }}>+{cell.length - 1} more sessions<span className="sr-only"> in {day}, {period.label}</span></button>}
          </td>;
        })}</tr>)}</tbody></table>
    </div>
    {cellView && <RecordInspector title={`${cellView.day} · ${OFFERING_PERIODS[cellView.index].label}`} subtitle="All sessions in this period" onClose={() => setCellView(null)}>{items.filter(item => item.slot.day === cellView.day && periodIndex(item.slot.startTime) === cellView.index).map(item => <SlotSummary key={`${item.offering._id}-${item.slotIdx}`} item={item} {...actions} onInspect={value => { setInspected(value); setCellView(null); }} />)}</RecordInspector>}
    {selected && <RecordInspector title={`${selected.offering.course?.code} · ${selected.slot.componentType}`} subtitle={selected.offering.course?.name} onClose={() => setInspected(null)}>
      <div className="portal-record-body"><dl className="portal-summary-list">{Object.entries({
        Publication: selected.offering.isPublished ? 'Published' : 'Unpublished',
        Term: selected.offering.term?.name || `${selected.offering.season} ${selected.offering.academicYear}`,
        'Eligible groups': (selected.offering.eligibleMajorGroups || []).map(g => `${offeringMajorLabel(g.major)} · Semester ${g.semester}`).join(', ') || 'None configured',
        Major: offeringMajorLabel(selected.slot.major || 'Both'), Group: selected.slot.groupNumber,
        Tutorial: selected.slot.componentType === 'lecture' ? 'Not applicable' : selected.slot.tutorialNumber,
        When: `${selected.slot.day} · ${selected.slot.startTime}–${selected.slot.endTime}`, Room: selected.slot.room,
        Instructor: selected.slot.instructor || 'None assigned', 'Maximum capacity': selected.slot.maxCapacity,
        'Assigned students': selected.slot.assignedStudentCount || 0,
        'Remaining capacity': selected.slot.remainingCapacity ?? selected.slot.maxCapacity - (selected.slot.assignedStudentCount || 0),
      }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? 'Not recorded'}</dd></div>)}</dl>
      {actions.isEditMode && <button type="button" className="primary" onClick={() => { actions.onEdit(selected.offering._id, selected.slotIdx, selected.slot); setInspected(null); }}>Edit this slot</button>}</div>
    </RecordInspector>}
  </>;
}
