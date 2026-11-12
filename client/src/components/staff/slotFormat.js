export const componentLabels = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };

export const statusClass = status => `sc-status sc-status--${String(status || '').toLowerCase()}`;

export function formatSlot(slot) {
  if (!slot) return 'Slot details unavailable';
  return `Group ${slot.groupNumber ?? '?'} · ${slot.day ?? '?'} ${slot.startTime ?? '?'}–${slot.endTime ?? '?'} · Room ${slot.room ?? '?'}`;
}

export { formatDateTime } from '../../utils/presentation.js';
