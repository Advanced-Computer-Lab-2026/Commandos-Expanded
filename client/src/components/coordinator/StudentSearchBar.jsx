export default function StudentSearchBar({
  value,
  onChange,
  placeholder = 'Search by ID, name, or email',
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
