import { useId, useState } from 'react';

export default function StudentSearchBar({ value, onChange }) {
  const id = useId();
  const [searchBy, setSearchBy] = useState('fullName');

  const handleSearchChange = (newValue) => {
    onChange({
      text: newValue,
      searchBy: searchBy,
    });
  };

  const handleSearchByChange = (newType) => {
    setSearchBy(newType);
    onChange({
      text: value,
      searchBy: newType,
    });
  };

  return (
    <div className="student-search">
      <label htmlFor={`${id}-type`}>Search by</label>
      <select
        id={`${id}-type`}
        value={searchBy}
        onChange={(e) => handleSearchByChange(e.target.value)}
        style={{
          padding: '10px 12px',
          borderRadius: '8px',
          border: '1px solid #cbd5e1',
          fontSize: '14px',
          backgroundColor: 'white',
          cursor: 'pointer',
          width: '160px',
        }}
      >
        <option value="fullName">Full Name</option>
        <option value="email">Email</option>
        <option value="studentId">Student ID</option>
      </select>
      <label htmlFor={`${id}-query`}>Search students</label>
      <input
        id={`${id}-query`}
        type="search"
        placeholder={`Search by ${searchBy === 'fullName' ? 'name' : searchBy === 'email' ? 'email' : 'student ID'}...`}
        value={value}
        onChange={(e) => handleSearchChange(e.target.value)}
        style={{
          flex: 1,
          padding: '10px 12px',
          borderRadius: '8px',
          border: '1px solid #cbd5e1',
          fontSize: '14px',
        }}
      />
    </div>
  );
}
