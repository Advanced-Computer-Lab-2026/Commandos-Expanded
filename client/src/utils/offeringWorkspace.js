import { OFFERING_PERIODS } from './offeringPeriods.js';
export const changedOfferings = (drafts, originals) => drafts.filter(draft => JSON.stringify(draft.slots) !== JSON.stringify(originals.find(item => item._id === draft._id)?.slots));
export function proposedMove(slot, day, index) {
  const period = OFFERING_PERIODS[index];
  if (!period || !['Saturday','Sunday','Monday','Tuesday','Wednesday','Thursday','Friday'].includes(day)) return null;
  // Moving to another day in the same displayed period preserves exact legacy times.
  const minute = time => { const [h,m] = time.split(':').map(Number); return h * 60 + m; };
  const current = [585,690,795,915].findIndex(end => minute(slot.startTime) <= end);
  return { ...slot, day, ...(index === (current < 0 ? 4 : current) ? {} : { startTime: period.s, endTime: period.e }) };
}
export function offeringUpdateBody(offering) {
  return { updatedAt: offering.updatedAt, course: offering.course?._id || offering.course,
    term: offering.term?._id || offering.term, academicYear: offering.term?.academicYear || offering.academicYear,
    season: offering.term?.season || offering.season, eligibleMajorGroups: offering.eligibleMajorGroups,
    assignedInstructors: (offering.assignedInstructors || []).map(item => item._id || item),
    isPublished: offering.isPublished, slots: offering.slots };
}
export async function settleOfferingUpdates(items, update) {
  const outcomes = await Promise.allSettled(items.map(item => Promise.resolve().then(() => update(item))));
  return outcomes.map((outcome, index) => ({ id: items[index]._id, label: `${items[index].course?.code || 'Offering'} · ${items[index]._id}`,
    success: outcome.status === 'fulfilled', error: outcome.status === 'rejected' ? outcome.reason?.response?.data?.message || outcome.reason?.message || 'Update failed.' : '' }));
}
