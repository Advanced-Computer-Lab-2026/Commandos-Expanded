import { Search } from 'lucide-react';

export default function GradPlanSearchBar({ searchText, onChange }) {
  return <label className="graduation-plan-search" htmlFor="grad-plan-search">
    Search graduation plans
    <span className="graduation-plan-search-input"><Search size={16} aria-hidden="true" />
      <input id="grad-plan-search" type="search" value={searchText} onChange={event => onChange(event.target.value)}
        placeholder="Student ID, advisor name or email" maxLength={120} />
    </span>
  </label>;
}
