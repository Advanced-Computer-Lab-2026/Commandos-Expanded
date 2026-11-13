export default function StudentSearchBar({ value, onChange }) {
  return (
    <div style={{ marginBottom: '16px', display: 'flex' }}>
      <input
        type="search"
        aria-label="Search students by name, email or student ID"
        placeholder="Search by name, email or student ID"
        maxLength={200}
        value={value}
        onChange={event => onChange(event.target.value)}
        style={{
          flex: 1, minWidth: 0,
          padding: '10px 12px',
          borderRadius: '8px',
          border: '1px solid #cbd5e1',
          fontSize: '14px',
        }}
      />
    </div>
  );
}
