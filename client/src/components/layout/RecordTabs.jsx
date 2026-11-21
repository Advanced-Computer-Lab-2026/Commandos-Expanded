import { useId, useRef, useState } from 'react';
import './RecordTabs.css';

// Related record views remain mounted after first visit so draft selections survive tab changes.
export default function RecordTabs({ tabs, label = 'Record sections' }) {
  const prefix = useId();
  const buttons = useRef([]);
  const [active, setActive] = useState(tabs[0]?.id);
  const [visited, setVisited] = useState(() => new Set([tabs[0]?.id]));
  const selected = tabs.some(tab => tab.id === active) ? active : tabs[0]?.id;
  const select = (id, index, focus = false) => {
    setActive(id);
    setVisited(previous => new Set(previous).add(id));
    if (focus) buttons.current[index]?.focus();
  };
  const onKeys = (event, index) => {
    let next;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    select(tabs[next].id, next, true);
  };

  return <section className="record-tabs" aria-label={label}>
    <div className="record-tabs-list" role="tablist" aria-label={label}>
      {tabs.map((tab, index) => <button key={tab.id} ref={element => { buttons.current[index] = element; }}
        id={`${prefix}-${tab.id}-tab`} type="button" role="tab" aria-selected={selected === tab.id}
        aria-controls={`${prefix}-${tab.id}-panel`} tabIndex={selected === tab.id ? 0 : -1}
        onClick={() => select(tab.id, index)} onKeyDown={event => onKeys(event, index)}>{tab.label}</button>)}
    </div>
    {tabs.map(tab => <div key={tab.id} id={`${prefix}-${tab.id}-panel`} className="record-tabs-panel"
      role="tabpanel" aria-labelledby={`${prefix}-${tab.id}-tab`} tabIndex={0} hidden={selected !== tab.id}>
      {visited.has(tab.id) ? tab.content : null}
    </div>)}
  </section>;
}
