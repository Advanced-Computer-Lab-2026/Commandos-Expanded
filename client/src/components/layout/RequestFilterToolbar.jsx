import ToolbarSearch from './ToolbarSearch';
import './requestFilterToolbar.css';

export default function RequestFilterToolbar({ value, onSearch, label, placeholder, filterCount = 4, children }) {
  return <div className="request-filter-toolbar filter-toolbar" style={{ '--request-filter-count': filterCount }}>
    <ToolbarSearch hideActions value={value} onChange={onSearch} onSearch={onSearch} label={label} placeholder={placeholder} />
    {children}
  </div>;
}
