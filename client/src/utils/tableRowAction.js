// Keep controls inside an openable row independent from the row's primary action.
export function openTableRow(event, action) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  if (event.target.closest('a, button, input, select, textarea, summary, details, [role="button"], [contenteditable="true"]')) return;
  action();
}
