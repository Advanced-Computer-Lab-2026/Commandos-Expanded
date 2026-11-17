export const initialsOf = name => name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0].toUpperCase()).join('') || '?';
// Professors lead the list; everyone else (other professors, TAs) keeps the order they were assigned in.
const isProfessor = person => /prof|doctor|^dr\b|lecturer/i.test(person.role || '');
export function staffOf(instructors = []) {
  const people = instructors.map(item => typeof item === 'object' && item ? { name: item.fullName || item.name || 'Unnamed instructor', role: item.role } : { name: String(item), role: '' });
  return [...people.filter(isProfessor), ...people.filter(person => !isProfessor(person))];
}
export const roleNote = person => person.role && person.role !== 'Instructor' ? person.role : '';
