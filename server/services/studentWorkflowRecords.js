import Schedule from '../models/Schedule.js';
import SwapRequest from '../models/SwapRequest.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import MandatoryRemovalRequest from '../models/MandatoryRemovalRequest.js';
import FinancialReversalRequest from '../models/FinancialReversalRequest.js';

export function effectiveSwap(swap, term, now = new Date()) {
  return swap?.status === 'Open' && term && new Date(term.normalStudentSwapDeadline) <= now
    ? { ...swap, status: 'Expired' } : swap;
}

export function findCurrentWorkflowSwap(swaps, studentId) {
  const matching = swaps.filter(row => [row.requesterStudent, row.responderStudent].some(value => String(value) === studentId));
  return matching.find(row => row.status === 'Open') ?? matching[0];
}

// Read the same current-term actions for directory, profile and dashboard projections.
// These records stay internal; callers select their own public response fields.
export async function loadWorkflowRecords(ids, term) {
  if (!term || !ids.length) return { schedules: [], swaps: [], requests: [] };
  const scope = { student: { $in: ids }, term: term._id };
  const [schedules, swaps, slots, extras, removals, reversals] = await Promise.all([
    Schedule.find(scope).sort({ updatedAt: -1 }).lean(),
    SwapRequest.find({ term: term._id, status: { $ne: 'Saved' },
      $or: [{ requesterStudent: { $in: ids } }, { responderStudent: { $in: ids } }] })
      .sort({ updatedAt: -1, _id: -1 }).lean(),
    SlotChangeRequest.find(scope).lean(), ExtraHoursRequest.find(scope).lean(),
    MandatoryRemovalRequest.find(scope).lean(), FinancialReversalRequest.find(scope).lean(),
  ]);
  return { schedules, swaps, requests: [
    ...slots.map(row => ({ ...row, type: 'Slot Change', link: '/coordinator/slot-changes' })),
    ...extras.map(row => ({ ...row, type: 'Extra Hours', status: row.coordinatorDecision, link: '/coordinator/extra-hours-requests' })),
    ...removals.map(row => ({ ...row, type: 'Mandatory Removal', link: '/coordinator/mandatory-removal-requests' })),
    ...reversals.map(row => ({ ...row, type: 'Financial Reversal', link: '/coordinator/extra-hours-requests/financial-records' })),
  ] };
}
