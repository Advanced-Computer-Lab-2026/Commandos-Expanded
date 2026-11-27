import { createHash } from 'node:crypto';
import { offeringResourceKey as key, slotsOverlap } from './offeringConflicts.js';

const id = value => String(value?._id ?? value);
const label = person => person.fullName || person.name;
const minutes = slot => {
  const parse = time => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };
  return parse(slot.endTime) - parse(slot.startTime);
};

export function auditOfferingResources(offerings, instructors) {
  const aliases = new Map();
  for (const person of instructors) for (const value of [person.fullName, person.name, person.email, id(person)]) {
    if (value) aliases.set(key(value), id(person));
  }
  const previous = new Map();
  const result = { instructorConflicts: 0, roomConflicts: 0, unresolvedInstructors: 0, slots: 0 };
  for (const offering of offerings) for (const slot of offering.slots || []) {
    result.slots++;
    const identity = aliases.get(key(slot.instructor));
    if (!identity) result.unresolvedInstructors++;
    const rows = previous.get(id(offering.term)) || [];
    for (const other of rows) {
      if (!slotsOverlap(slot, other.slot)) continue;
      if (key(slot.instructor) && (identity || key(slot.instructor)) === (other.identity || key(other.slot.instructor))) result.instructorConflicts++;
      if (key(slot.room) && key(slot.room) === key(other.slot.room)) result.roomConflicts++;
    }
    rows.push({ slot, identity }); previous.set(id(offering.term), rows);
  }
  return result;
}

// Keep every slot's identity, day, time, group and capacity. Change only staff/rooms.
export function planOfferingResourceAssignments(offerings, instructors) {
  const people = instructors.map(person => ({ ...person }));
  const newInstructors = [], updates = [], roomChanges = [];
  const bookedPeople = new Map(), bookedRooms = new Map(), workload = new Map();
  const aliases = new Map();
  const register = person => {
    for (const value of [person.fullName, person.name, person.email, id(person)]) if (value) aliases.set(key(value), person);
  };
  people.forEach(register);
  const addPerson = role => {
    const kind = role === 'Lecturer' ? 'lecturer' : 'instructor';
    let number = 1, email;
    do { email = `scheduling.${kind}${String(number++).padStart(3, '0')}@guc.edu.eg`; } while (people.some(person => key(person.email) === email));
    const fullName = `Scheduling ${role} ${String(number - 1).padStart(3, '0')}`;
    const person = { _id: createHash('sha256').update(`offering-resources:${email}`).digest('hex').slice(0, 24), email, fullName, name: fullName, role };
    people.push(person); newInstructors.push(person); register(person); return person;
  };
  const available = (bookings, resource, slot) => !(bookings.get(resource) || []).some(other => slotsOverlap(slot, other));
  const reserve = (bookings, resource, slot) => { const rows = bookings.get(resource) || []; rows.push(slot); bookings.set(resource, rows); };
  const ordered = [...offerings].sort((a, b) => id(a.term).localeCompare(id(b.term))
    || (b.slots || []).reduce((n, s) => n + (s.assignedStudentCount || 0), 0) - (a.slots || []).reduce((n, s) => n + (s.assignedStudentCount || 0), 0)
    || id(a).localeCompare(id(b)));
  for (const offering of ordered) {
    const term = id(offering.term), used = new Map();
    const slots = (offering.slots || []).map(original => {
      const slot = { ...original };
      const role = slot.componentType === 'lecture' ? 'Lecturer' : 'Instructor';
      const pool = people.filter(person => person.role === role && label(person));
      const free = pool.filter(person => available(bookedPeople, `${term}:${id(person)}`, slot));
      const preferred = aliases.get(key(slot.instructor));
      let person = free.find(candidate => preferred && id(candidate) === id(preferred));
      person ||= free.sort((a, b) => (workload.get(`${term}:${id(a)}`) || 0) - (workload.get(`${term}:${id(b)}`) || 0) || id(a).localeCompare(id(b)))[0];
      person ||= addPerson(role);
      slot.instructor = label(person); used.set(id(person), person);
      reserve(bookedPeople, `${term}:${id(person)}`, slot);
      workload.set(`${term}:${id(person)}`, (workload.get(`${term}:${id(person)}`) || 0) + minutes(slot));
      if (!key(slot.room) || !available(bookedRooms, `${term}:${key(slot.room)}`, slot)) {
        let number = 1, room;
        do { room = `Teaching Room ${String(number++).padStart(3, '0')}`; } while (!available(bookedRooms, `${term}:${key(room)}`, slot));
        roomChanges.push({ offering: id(offering), slotId: id(slot), previousRoom: slot.room, room });
        slot.room = room;
      }
      reserve(bookedRooms, `${term}:${key(slot.room)}`, slot);
      return slot;
    });
    // The offering editor requires both staff roles on its roster.
    for (const role of ['Lecturer', 'Instructor']) if (![...used.values()].some(person => person.role === role)) {
      const roster = new Set((offering.assignedInstructors || []).map(id));
      const person = people.find(person => person.role === role && label(person) && roster.has(id(person)))
        || people.find(person => person.role === role && label(person)) || addPerson(role);
      used.set(id(person), person);
    }
    updates.push({ ...offering, slots, assignedInstructors: [...used.keys()] });
  }
  const audit = auditOfferingResources(updates, people);
  if (audit.instructorConflicts || audit.roomConflicts || audit.unresolvedInstructors) throw new Error('Resource assignment plan still has conflicts.');
  return { offerings: updates, newInstructors, instructors: people, roomChanges, audit };
}
