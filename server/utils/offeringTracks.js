export function normalizeGroupLabel(value) {
  const label = String(value ?? '').trim().toUpperCase();
  const number = label.match(/^(?:G)?(\d+)$/);
  return number ? number[1].replace(/^0+(?=\d)/, '') : label;
}
export const sameOfferingGroup = (a, b) => Boolean(normalizeGroupLabel(a)) && normalizeGroupLabel(a) === normalizeGroupLabel(b);
export const sameTutorial = (a, b) => Boolean(String(a ?? '').trim()) && String(a).trim().toUpperCase() === String(b ?? '').trim().toUpperCase();
export const meetingsOverlap = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
export const tracksAttendTogether = (a, b) => a.componentType === 'lecture' || b.componentType === 'lecture' || !a.tutorialNumber || !b.tutorialNumber || sameTutorial(a.tutorialNumber,b.tutorialNumber);
