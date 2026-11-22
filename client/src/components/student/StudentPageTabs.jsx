import { Children, useId, useState } from 'react';

export function StudentTabPanel({ children }) { return children; }
export default function StudentPageTabs({ children, label, initialTab, selectedTab, onTabChange }) {
  const panels = Children.toArray(children);
  const [localSelected, setLocalSelected] = useState(initialTab || panels[0]?.props.name);
  const selected = selectedTab ?? localSelected;
  const setSelected = value => { setLocalSelected(value); onTabChange?.(value); };
  const id = useId();
  return <div className="student-page-tabs">
    <div className="student-page-tab-list" role="tablist" aria-label={label} onKeyDown={event => {
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      event.preventDefault();
      const index = panels.findIndex(panel => panel.props.name === selected);
      const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? panels.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + panels.length) % panels.length;
      const next = panels[nextIndex].props.name;
      setSelected(next); document.getElementById(`${id}-${next}-tab`)?.focus();
    }}>{panels.map(panel => <button type="button" role="tab" key={panel.props.name} id={`${id}-${panel.props.name}-tab`} aria-controls={`${id}-${panel.props.name}-panel`} aria-selected={selected === panel.props.name} tabIndex={selected === panel.props.name ? 0 : -1} onClick={() => setSelected(panel.props.name)}>{panel.props.label}</button>)}</div>
    {panels.map(panel => <div className="student-page-tab-panel" key={panel.props.name} role="tabpanel" id={`${id}-${panel.props.name}-panel`} aria-labelledby={`${id}-${panel.props.name}-tab`} hidden={selected !== panel.props.name}>{panel.props.children}</div>)}
  </div>;
}
