import { useState } from 'react';

export default function OfferingSlotControls({ course, type, setType, group, setGroup, selectedTuts, setSelectedTuts }) {
  const [tutorialText, setTutorialText] = useState(() => selectedTuts.join(', '));
  const clearTutorials = () => { setTutorialText(''); setSelectedTuts([]); };
  return <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', fontSize: '12px' }}>
    <label>Type
      <select value={course?.[type + 'Hours'] > 0 ? type : ''} onChange={event => { setType(event.target.value); clearTutorials(); }} style={{ display: 'block', marginTop: '5px', width: '100%' }}>
        <option value="">Choose an available component</option>
        {['lecture', 'tutorial', 'lab'].map(component => <option key={component} value={component} disabled={!(course?.[component + 'Hours'] > 0)}>{component === 'lecture' ? 'Lecture' : component === 'tutorial' ? 'Tutorial' : 'Lab'}</option>)}
      </select>
    </label>
    <label>Group Number
      <input type="text" required value={group} placeholder="e.g. 1 or G1" onChange={event => { setGroup(event.target.value); clearTutorials(); }} style={{ display: 'block', marginTop: '5px', width: '100%' }} />
    </label>
    {type !== 'lecture' && group.trim() && <label>Tutorial / lab number(s)
      <input type="text" required value={tutorialText} placeholder="e.g. 5 or 5, 6, 7" onChange={event => {
        const value = event.target.value;
        setTutorialText(value);
        setSelectedTuts([...new Set(value.split(',').map(item => item.trim()).filter(Boolean))]);
      }} style={{ display: 'block', marginTop: '5px', width: '100%' }} />
      <small>Enter one number or separate several with commas.</small>
    </label>}
  </div>;
}
