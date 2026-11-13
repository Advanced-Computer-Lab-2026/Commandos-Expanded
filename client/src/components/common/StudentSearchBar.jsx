export default function StudentSearchBar({ value, onChange }) {
  return (
    <div className="student-search-bar">
      <input
        type="search"
        aria-label="Search students by name, email or student ID"
        placeholder="Search by name, email or student ID"
        maxLength={200}
        value={value}
        onChange={event => onChange(event.target.value)}
      />
    </div>
  );
}
