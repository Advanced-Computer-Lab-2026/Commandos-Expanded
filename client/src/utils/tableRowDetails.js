const interactive = 'a,button,input,select,textarea,label,summary,[role="button"],[role="link"],[role="checkbox"],[role="combobox"],[contenteditable]:not([contenteditable="false"])';

export function isRowControl(target) { return Boolean(target?.closest?.(interactive)); }

export function findRowDetailAction(row) {
  return [...row.querySelectorAll('[data-row-detail-action]')].find(action =>
    action.closest('tr') === row && !action.closest('[hidden],[role="menu"]'));
}

export function isRecordRow(row) {
  return Boolean(row && !row.closest('thead,tfoot') && [...row.cells].some(cell => cell.tagName === 'TD' && cell.colSpan === 1));
}

// Only summarize information already rendered for the current user. Rows with
// an existing details action continue to use that action and its API/route.
export function readRowDetails(row) {
  const header = row.closest('table')?.tHead?.rows;
  const headings = header?.length ? [...header[header.length - 1].cells].flatMap(cell => Array(cell.colSpan || 1).fill((cell.innerText || cell.textContent || '').trim())) : [];
  return [...row.cells].flatMap((cell, index) => {
    const label = cell.dataset.label || headings[index] || `Field ${index + 1}`;
    if (/^(actions?|details|records|select)$/i.test(label.trim())) return [];
    const copy = cell.cloneNode(true);
    copy.querySelectorAll('.sr-only,.table-row-detail-trigger,svg,[hidden],[role="menu"],input,select,textarea').forEach(element => element.remove());
    copy.querySelectorAll('br,small,p,div,span,strong').forEach(element => element.append('\n'));
    const text = (copy.textContent || '').split('\n').map(line => line.trim()).filter(Boolean).join('\n');
    const values = [...cell.querySelectorAll('input:not([type="hidden"]):not([type="password"]):not([type="checkbox"]):not([type="radio"]),select,textarea')].map(control => control.tagName === 'SELECT' ? [...control.selectedOptions].map(option => option.textContent).join(', ') : control.value).filter(Boolean);
    const value = [text, ...values].filter(Boolean).join('\n');
    return value ? [{ label, value }] : [];
  });
}
