// Study group labels G1, 1 and 01 identify the same numeric group.
export function normalizeStudyGroup(value) {
  const label = String(value ?? '').trim().toUpperCase();
  const numeric = label.match(/^(?:G)?(\d+)$/);
  return numeric ? numeric[1].replace(/^0+(?=\d)/, '') : label;
}
export function slotMatchesStudyGroup(slot, studyGroup) {
  const group = normalizeStudyGroup(studyGroup);
  return Boolean(group) && normalizeStudyGroup(slot.groupNumber) === group;
}
