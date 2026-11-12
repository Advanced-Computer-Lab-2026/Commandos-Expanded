import PortalSelect from '../common/PortalSelect';
import SlotMajorSelect from './SlotMajorSelect';
export default function OfferingSlotControls({ course, eligibleMajorGroups, major, setMajor, type, setType, group, setGroup, tutorialNumber, setTutorialNumber }) {
  return <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', fontSize: '12px' }}>
    <label>Type<PortalSelect label="Type" value={course?.[type + 'Hours'] > 0 ? type : ''} onChange={event => setType(event.target.value)}>
      <option value="">Choose an available component</option>
      {['lecture', 'tutorial', 'lab'].map(component => <option key={component} value={component} disabled={!(course?.[component + 'Hours'] > 0)}>{component === 'lecture' ? 'Lecture' : component === 'tutorial' ? 'Tutorial' : 'Lab'}</option>)}
    </PortalSelect></label>
    <SlotMajorSelect groups={eligibleMajorGroups} value={major} onChange={setMajor} />
    <label>Group Number<input type="text" required value={group} placeholder="e.g. 1 or G1" onChange={event => setGroup(event.target.value)} /></label>
    {type !== 'lecture' && <label>Tutorial Number<input type="text" required value={tutorialNumber} placeholder="e.g. 10" onChange={event => setTutorialNumber(event.target.value)} /></label>}
  </div>;
}
