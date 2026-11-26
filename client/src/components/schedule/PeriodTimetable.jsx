import { Fragment } from 'react';
import { OFFERING_PERIODS } from '../../utils/offeringPeriods';
import { timetablePeriodIndex } from '../../utils/timetablePeriod';
import './PeriodTimetable.css';

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const SLOT_LABELS = ['First slot', 'Second slot', 'Third slot', 'Fourth slot', 'Fifth slot'];

export default function PeriodTimetable({ slots = [], renderSlot, renderCellStart, renderCellContent, getCellProps, showDaysOff = false, label = 'Weekly schedule', tableClassName = '', scrollClassName = '', compact = false }) {
  const entries = slots.map((slot, index) => ({
    slot,
    index,
    period: compact
      ? OFFERING_PERIODS.findIndex(period => period.s === slot.startTime && period.e === slot.endTime)
      : timetablePeriodIndex(slot.startTime),
  }));
  const hasOtherTimes = entries.some(entry => entry.period === -1);
  const classes = `period-timetable ${compact ? 'period-timetable--compact' : ''} ${tableClassName}`;
  return <div className={`period-timetable-scroll ${scrollClassName}`}>
    <table className={classes} aria-label={label}>
      <thead><tr>
        <th scope="col">Day</th>
        {OFFERING_PERIODS.map((period, index) => <th scope="col" key={period.s}>
          {compact ? SLOT_LABELS[index] : `Slot ${index + 1}`}
          <span>{period.s} – {period.e}</span>
        </th>)}
        {hasOtherTimes && <th scope="col">Other times</th>}
      </tr></thead>
      <tbody>{DAYS.map(day => <tr key={day}>
        <th scope="row">{day}{showDaysOff && !slots.some(slot => slot.day === day) && <span className="period-day-off">Day off</span>}</th>
        {OFFERING_PERIODS.map((period, index) => {
          const cell = entries.filter(entry => entry.slot.day === day && entry.period === index).sort((a,b) => String(a.slot.startTime || '').localeCompare(String(b.slot.startTime || '')) || a.index - b.index);
          return <td key={period.s} {...getCellProps?.(day, period, index)}>
          {renderCellStart?.(day, period, index)}
          {renderCellContent ? renderCellContent(cell, day, period, index) : cell.map(entry => <Fragment key={entry.index}>{renderSlot(entry.slot, entry.index)}</Fragment>)}
        </td>; })}
        {hasOtherTimes && <td>{entries
          .filter(entry => entry.slot.day === day && entry.period === -1)
          .sort((a, b) => a.slot.startTime.localeCompare(b.slot.startTime))
          .map(entry => <Fragment key={entry.index}>{renderSlot(entry.slot, entry.index)}</Fragment>)}</td>}
      </tr>)}</tbody>
    </table>
  </div>;
}
