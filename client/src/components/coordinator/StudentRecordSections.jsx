import { useId, useState } from 'react';

export default function StudentRecordSections({ sections, label = 'Student information' }) {
  const prefix = useId();
  const [selected, setSelected] = useState(sections[0]?.id);
  const [visited, setVisited] = useState([sections[0]?.id]);
  const select = id => { setSelected(id); setVisited(current => current.includes(id) ? current : [...current, id]); };
  const active = sections.some(section => section.id === selected) ? selected : sections[0]?.id;

  function handleKeys(event, index) {
    let next;
    if (event.key === 'ArrowRight') next = (index + 1) % sections.length;
    if (event.key === 'ArrowLeft') next = (index - 1 + sections.length) % sections.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = sections.length - 1;
    if (next == null) return;
    event.preventDefault();
    select(sections[next].id);
    event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[next].focus();
  }

  return <div className="student-record-sections">
    <div className="student-record-tabs" role="tablist" aria-label={label}>
      {sections.map((section, index) => <button key={section.id} type="button" role="tab"
        id={`${prefix}-${section.id}-tab`} aria-controls={`${prefix}-${section.id}-panel`}
        aria-selected={active === section.id} tabIndex={active === section.id ? 0 : -1}
        onClick={() => select(section.id)} onKeyDown={event => handleKeys(event, index)}>
        {section.label}
      </button>)}
    </div>
    {sections.map(section => <section key={section.id} role="tabpanel" tabIndex={0}
      id={`${prefix}-${section.id}-panel`} aria-labelledby={`${prefix}-${section.id}-tab`}
      hidden={active !== section.id} className="student-record-tabpanel">
      {visited.includes(section.id) && section.content}
    </section>)}
  </div>;
}
