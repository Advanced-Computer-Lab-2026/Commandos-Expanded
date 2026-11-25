import { Fragment } from 'react';
import { OFFERING_PERIODS } from '../../utils/offeringPeriods';
import { timetablePeriodIndex } from '../../utils/timetablePeriod';
import './PeriodTimetable.css';

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
export default function PeriodTimetable({ slots = [], renderSlot, renderCellStart, renderCellContent, getCellProps, showDaysOff = false, label = 'Weekly schedule', tableClassName = '', scrollClassName = '' }) {
  const entries = slots.map((slot, index) => ({ slot, index, period:timetablePeriodIndex(slot.startTime) }));
  return <div className={`period-timetable-scroll ${scrollClassName}`}>
    <table className={`period-timetable ${tableClassName}`} aria-label={label}>
      <thead><tr><th scope="col">Day</th>{OFFERING_PERIODS.map((period, index) => <th scope="col" key={period.s}>Slot {index + 1}<span>{period.s}–{period.e}</span></th>)}</tr></thead>
      <tbody>{DAYS.map(day => <tr key={day}>
        <th scope="row">{day}{showDaysOff && !slots.some(slot => slot.day === day) && <span className="period-day-off">Day off</span>}</th>
        {OFFERING_PERIODS.map((period, index) => {
          const cell = entries.filter(entry => entry.slot.day === day && entry.period === index).sort((a,b) => String(a.slot.startTime || '').localeCompare(String(b.slot.startTime || '')) || a.index - b.index);
          return <td key={period.s} {...getCellProps?.(day, period, index)}>
          {renderCellStart?.(day, period, index)}
          {renderCellContent ? renderCellContent(cell, day, period, index) : cell.map(entry => <Fragment key={entry.index}>{renderSlot(entry.slot, entry.index)}</Fragment>)}
        </td>; })}
      </tr>)}</tbody>
    </table>
  </div>;
}
