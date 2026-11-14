import { useState } from 'react';
import SelectField from './SelectField';

export default function StudentSearchBar({ value, onChange, combined = false, placeholder }) {
  const [searchBy, setSearchBy] = useState('fullName');

  const handleSearchChange = (newValue) => {
    onChange({
      text: newValue,
      searchBy: combined ? undefined : searchBy,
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
    <div className="student-search-bar">
      {!combined && <SelectField label="Search students by" value={searchBy} onChange={handleSearchByChange}
        options={[{value:'fullName',label:'Full name'},{value:'email',label:'Email'},{value:'studentId',label:'Student ID'}]} />}
      <input
        type="search"
        aria-label={combined ? 'Search by student name, ID or email' : 'Search students'}
        placeholder={placeholder || (combined ? 'Search by name, ID or email' : `Search by ${searchBy === 'fullName' ? 'name' : searchBy === 'email' ? 'email' : 'student ID'}...`)}
        value={value}
        onChange={(e) => handleSearchChange(e.target.value)}
      />
    </div>
  );
}
