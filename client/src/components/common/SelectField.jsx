import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import './SelectField.css';

// Select-only combobox: focus stays on the trigger while the listbox is open.
export default function SelectField({ value, options, onChange, label, labelledBy, disabled = false }) {
  const id = useId();
  const trigger = useRef(null), popup = useRef(null), search = useRef({ text: '', time: 0 });
  const [open, setOpen] = useState(false), [active, setActive] = useState(0);
  const [position, setPosition] = useState({ top: 0, left: 0, width: 240, maxHeight: 280 });
  const selected = options.findIndex(option => String(option.value) === String(value));
  const selectedOption = options[selected];
  function show(index = selected >= 0 ? selected : 0) { setActive(index); setOpen(true); }
  function choose(index) {
    if (!options[index]) return;
    onChange(options[index].value); setOpen(false); trigger.current?.focus();
  }
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = trigger.current.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom - 12, above = rect.top - 12;
      const flip = below < 180 && above > below;
      const maxHeight = Math.min(280, Math.max(80, flip ? above : below));
      const width = Math.min(Math.max(rect.width, 240), window.innerWidth - 24);
      setPosition({ left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)), width, maxHeight,
        ...(flip ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }) });
    };
    place();
    const outside = event => {
      if (!trigger.current?.contains(event.target) && !popup.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', place); window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true);
    };
  }, [open]);
  useEffect(() => { if (open) popup.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' }); }, [active, open]);
  function keys(event) {
    if (event.key === 'Tab') { setOpen(false); return; }
    if (event.key === 'Escape') { event.preventDefault(); setOpen(false); return; }
    if (['Enter', ' '].includes(event.key)) {
      event.preventDefault(); if (open) choose(active); else show(); return;
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
        : Math.max(0, Math.min(options.length - 1, (open ? active : Math.max(selected, 0)) + (event.key === 'ArrowDown' ? 1 : -1)));
      show(next); return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now();
      const text = (now - search.current.time < 700 ? search.current.text : '') + event.key.toLowerCase();
      search.current = { text, time: now };
      const index = options.findIndex(option => option.label.toLowerCase().startsWith(text));
      if (index >= 0) { event.preventDefault(); show(index); }
    }
  }
  return <>
    <button ref={trigger} type="button" role="combobox" className="portal-select-trigger" disabled={disabled}
      aria-label={label} aria-labelledby={labelledBy} aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-list`}
      aria-activedescendant={open && options[active] ? `${id}-${active}` : undefined}
      onClick={() => open ? setOpen(false) : show()} onKeyDown={keys}>
      <span>{selectedOption?.label || 'Choose an option'}</span><ChevronDown size={16} aria-hidden="true" />
    </button>
    {open && createPortal(<div ref={popup} id={`${id}-list`} role="listbox" aria-label={label} aria-labelledby={labelledBy}
      className="portal-select-popup" style={position}>
      {options.map((option, index) => <div key={option.value} id={`${id}-${index}`} data-index={index} role="option"
        aria-selected={index === selected} className={index === active ? 'is-active' : ''}
        onPointerMove={() => setActive(index)} onMouseDown={event => event.preventDefault()} onClick={() => choose(index)}>
        <span>{option.label}</span>{index === selected && <Check size={15} aria-hidden="true" />}
      </div>)}
    </div>, document.body)}
  </>;
}
