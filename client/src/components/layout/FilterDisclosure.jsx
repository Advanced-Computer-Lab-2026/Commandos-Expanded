import { SlidersHorizontal, ChevronDown } from 'lucide-react';

// Native disclosure keeps hidden filters mounted so their values and labels survive.
export default function FilterDisclosure({ children, count = 0, label = 'Filters' }) {
  return <details className="portal-filters">
    <summary><SlidersHorizontal size={15} aria-hidden="true" /><span>{label}</span>
      {count > 0 && <span className="portal-filter-count">{count} active</span>}
      <ChevronDown size={14} className="portal-disclosure-arrow" aria-hidden="true" />
    </summary>
    <div className="portal-filter-fields">{children}</div>
  </details>;
}
