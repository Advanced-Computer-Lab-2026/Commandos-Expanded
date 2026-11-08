import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';

/* Req 44: one box that matches a student ID, a student name or a course code. Typing is debounced. */
export default function SlotChangeSearchBar({ value, onChange }) {
  const [text, setText] = useState(value);

  useEffect(() => {
    if (text.trim() === value) return undefined;
    const timer = setTimeout(() => onChange(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text, value, onChange]);

  return <label className="sc-search">
    <span className="sr-only">Search slot-change requests</span>
    <Search size={18} aria-hidden="true" />
    <input type="search" value={text} maxLength={200} placeholder="Search by student ID, student name or course code"
      onChange={event => setText(event.target.value)} />
  </label>;
}
