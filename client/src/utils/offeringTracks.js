import { slotMajorsOverlap, slotMajorSet } from './slotMajor.js';
export function normalizeGroupLabel(value) {
  const label = String(value ?? '').trim().toUpperCase();
  const number = label.match(/^(?:G)?(\d+)$/);
  return number ? number[1].replace(/^0+(?=\d)/, '') : label;
}
export const sameOfferingGroup = (a, b) => Boolean(normalizeGroupLabel(a)) && normalizeGroupLabel(a) === normalizeGroupLabel(b);
export const sameTutorial = (a, b) => Boolean(String(a ?? '').trim()) && String(a).trim().toUpperCase() === String(b ?? '').trim().toUpperCase();
export const meetingsOverlap = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
export const tracksAttendTogether = (a, b) => slotMajorsOverlap(a,b) && (a.componentType === 'lecture' || b.componentType === 'lecture' || !a.tutorialNumber || !b.tutorialNumber || sameTutorial(a.tutorialNumber,b.tutorialNumber));

// A tutorial track belongs to one lecture group within a course offering.
export function tutorialGroupError(slots) {
 const owners=new Map();
 for(const slot of slots){
  if(!['tutorial','lab'].includes(slot.componentType)) continue;
  const number=String(slot.tutorialNumber??'').trim().toUpperCase();
  if(!number)continue;
  for(const major of slotMajorSet(slot.major)) {
   const key=major+':'+number, owner=owners.get(key);
   if(owner && !sameOfferingGroup(owner,slot.groupNumber))return 'Tutorial/lab number '+slot.tutorialNumber+' already belongs to group '+owner+' for '+(major==='CS'?'MET':major)+'. It cannot be assigned to another group for that major in this offering.';
   owners.set(key,slot.groupNumber);
  }
 }
 return null;
}
