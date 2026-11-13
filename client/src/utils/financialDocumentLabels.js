const labels = new Map([
  ['Payment Receipt', 'Paid Receipt'],
  ['Deferred-Payment Confirmation', 'Deferred-Payment Confirmation'],
]);

// Presentation only: API enum values still drive eligibility and download logic.
export function financialDocumentLabel(recordType) {
  return labels.get(recordType) ?? 'Financial Document';
}
