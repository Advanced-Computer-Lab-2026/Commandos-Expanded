import ToolbarSearch from '../layout/ToolbarSearch';

export default function GradPlanSearchBar({ searchText, onChange, onSearch, onClear, loading }) {
  return <ToolbarSearch value={searchText} onChange={onChange} onSearch={onSearch} onClear={onClear} loading={loading}
    label="Search graduation plans" placeholder="Search by student ID, advisor name or GUC email..." maxLength={120} />;
}
