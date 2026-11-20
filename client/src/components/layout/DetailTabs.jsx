import { useId, useState } from 'react';

export default function DetailTabs({ tabs, label = 'Record sections', initialTab }) {
  const id = useId();
  const [selected, setSelected] = useState(initialTab || tabs[0]?.id);
  const [visited, setVisited] = useState(() => new Set([initialTab || tabs[0]?.id]));
  const active = tabs.some(tab => tab.id === selected) ? selected : tabs[0]?.id;
  const choose = tab => { setSelected(tab); setVisited(previous => new Set([...previous, tab])); };
  return <div className="detail-tabs">
    <div role="tablist" aria-label={label} className="detail-tab-list" onKeyDown={event => {
      const index = tabs.findIndex(tab => tab.id === active);
      const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
      if (next >= 0) { event.preventDefault(); choose(tabs[next].id); document.getElementById(`${id}-${tabs[next].id}-tab`)?.focus(); }
    }}>
      {tabs.map(tab => <button key={tab.id} id={`${id}-${tab.id}-tab`} role="tab" type="button" aria-selected={active === tab.id} aria-controls={`${id}-${tab.id}-panel`} tabIndex={active === tab.id ? 0 : -1} onClick={() => choose(tab.id)}>{tab.label}</button>)}
    </div>
    {tabs.map(tab => <section key={tab.id} id={`${id}-${tab.id}-panel`} role="tabpanel" aria-labelledby={`${id}-${tab.id}-tab`} hidden={active !== tab.id} className="detail-tab-panel" tabIndex={0}>{visited.has(tab.id) || active === tab.id ? tab.content : null}</section>)}
  </div>;
}
