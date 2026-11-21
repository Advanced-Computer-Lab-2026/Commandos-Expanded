import PortalSelect from '../common/PortalSelect';
import { OFFERING_PERIODS, offeringPeriodTimes } from '../../utils/offeringPeriods';

export default function SlotTimeSelect({ slot, onChange }) {
  const current = OFFERING_PERIODS.find(period => period.s === slot.startTime && period.e === slot.endTime);
  // Display legacy values so an administrator can explicitly replace them with a fixed period.
  const legacy = !current && Boolean(slot.startTime && slot.endTime);
  return <label>Slot
    <PortalSelect label="Slot" required value={current?.s || (legacy ? 'current' : '')} onChange={event => {
      const times = offeringPeriodTimes(event.target.value);
      if (times) onChange(times);
    }}>
      {legacy ? <option value="current" disabled>Current timing ({slot.startTime}-{slot.endTime})</option>
        : <option value="" disabled>Choose a slot</option>}
      {OFFERING_PERIODS.map(period => <option key={period.s} value={period.s}>{period.label}</option>)}
    </PortalSelect>
  </label>;
}
