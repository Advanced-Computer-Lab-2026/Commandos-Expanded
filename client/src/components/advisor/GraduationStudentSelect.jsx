import PortalState from '../layout/PortalState';
import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { getAdvisorStudents } from '../../api/advisorStudentDirectoryApi';
import { useResource } from '../admin/adminHooks';

const loadStudents = params => getAdvisorStudents(params).then(response => response.data);
const studentLabel = student => `${student.fullName} (${student.studentId || student.email || 'ID not recorded'})`;

export default function GraduationStudentSelect({ value, student, disabled, onChange }) {
  const id = useId();
  const root = useRef(null), input = useRef(null);
  const [open, setOpen] = useState(false), [search, setSearch] = useState(''), [active, setActive] = useState(-1);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => clearTimeout(timeout);
  }, [search]);
  const resource = useResource(loadStudents, { search: debouncedSearch, limit: 100 });
  const loading = resource.loading || search.trim() !== debouncedSearch;
  const items = loading ? [] : resource.data?.items || [];
  const selected = student || items.find(item => item._id === value);
  const display = open ? search : value ? selected ? studentLabel(selected) : 'Selected student' : '';
  useEffect(() => {
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);
  useEffect(() => {
    if (open && active >= 0) root.current?.querySelector(`[data-student-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);
  function choose(item) { onChange(item); setOpen(false); setSearch(''); setActive(-1); }
  return <div className="graduation-student-select" ref={root}>
    <label htmlFor={id}>Student</label>
    <div className="graduation-student-input">
      <input id={id} ref={input} type="text" role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={`${id}-options`}
        aria-activedescendant={open && items[active] ? `${id}-option-${active}` : undefined} autoComplete="off" maxLength={120}
        placeholder="Search or select an advising student" value={display} disabled={disabled}
        onFocus={() => { setOpen(true); setActive(-1); }}
        onClick={() => { if (!open) { setOpen(true); setSearch(''); setActive(-1); } }}
        onChange={event => { setSearch(event.target.value); setActive(-1); setOpen(true); }}
        onBlur={event => { if (!root.current?.contains(event.relatedTarget)) setOpen(false); }}
        onKeyDown={event => {
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); setSearch(''); }
          if (event.key === 'Tab') setOpen(false);
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault(); setOpen(true);
            setActive(index => Math.max(0, Math.min(items.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1))));
          }
          if (event.key === 'Enter') { event.preventDefault(); if (open && items[active]) choose(items[active]); }
        }} />
      <ChevronDown size={16} aria-hidden="true" />
    </div>
    {open && <div className="graduation-student-options">
      {loading ? <PortalState tone="loading" compact title="Searching students" /> : resource.error ? <PortalState tone="error" compact title="Student search failed" description={resource.error} actionLabel="Try again" onAction={resource.reload} /> : <>
        {value && <button type="button" className="text-button" onMouseDown={event => event.preventDefault()} onClick={() => choose(null)}>Clear selection</button>}
        <div id={`${id}-options`} role="listbox" aria-label="Advising students">
          {items.map((item, index) => <div key={item._id} id={`${id}-option-${index}`} data-student-index={index} role="option" aria-selected={value === item._id}
            className={index === active ? 'is-active' : ''} onMouseDown={event => event.preventDefault()} onPointerMove={() => setActive(index)} onClick={() => choose(item)}>{studentLabel(item)}</div>)}
        </div>
        {!items.length && <PortalState tone="filtered" compact title="No matching students" />}
        {resource.data?.total > items.length && <p>Showing the first {items.length} matches. Type more to narrow the list.</p>}
      </>}
    </div>}
  </div>;
}
