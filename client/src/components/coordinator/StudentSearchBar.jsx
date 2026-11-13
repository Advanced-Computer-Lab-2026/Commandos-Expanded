export default function StudentSearchBar({
  value,
  onChange,
  placeholder = 'Search by name, email or student ID',
}) {
  return (
    <input
      type="search"
      aria-label="Search students"
      placeholder={placeholder}
      value={value}
      onChange={event => onChange(event.target.value)}
    />
  );
}
