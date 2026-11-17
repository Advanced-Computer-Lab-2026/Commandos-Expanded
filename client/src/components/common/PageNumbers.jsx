import { ChevronLeft, ChevronRight } from 'lucide-react';
import './PageNumbers.css';

// Page numbers to show: first, last and the neighbours of the current page, with gaps marked as 'gap-start' / 'gap-end'.
function pageItems(page, pageCount) {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, index) => index + 1);
  const items = new Set([1, pageCount, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4].forEach(value => items.add(value));
  if (page >= pageCount - 2) [pageCount - 3, pageCount - 2, pageCount - 1].forEach(value => items.add(value));
  const sorted = [...items].filter(value => value >= 1 && value <= pageCount).sort((a, b) => a - b);
  return sorted.flatMap((value, index) => {
    const gap = index > 0 ? value - sorted[index - 1] : 1;
    if (gap === 2) return [value - 1, value]; // a gap of one page is shown as that page, not as an ellipsis
    return gap > 2 ? [index < sorted.length / 2 ? 'gap-start' : 'gap-end', value] : [value];
  });
}

export default function PageNumbers({ page, total, limit, noun = 'results', disabled = false, onPage }) {
  const pageCount = Math.max(1, Math.ceil(total / limit));
  const current = Math.min(page, pageCount);
  const go = value => { if (!disabled && value !== current && value >= 1 && value <= pageCount) onPage(value); };
  return <nav className="page-numbers" aria-label="Pagination">
    <span className="page-numbers-summary">Page <strong>{current}</strong> of <strong>{pageCount}</strong><span aria-hidden="true"> · </span><span>{total} {total === 1 ? noun.replace(/s$/, '') : noun}</span></span>
    <ol className="page-numbers-list">
      <li><button type="button" className="page-numbers-step" disabled={disabled || current <= 1} onClick={() => go(current - 1)} aria-label="Previous page"><ChevronLeft size={16} aria-hidden="true" /> Previous</button></li>
      {pageItems(current, pageCount).map(item => typeof item === 'string'
        ? <li key={item} className="page-numbers-gap" aria-hidden="true">…</li>
        : <li key={item}><button type="button" className="page-numbers-page" disabled={disabled} aria-current={item === current ? 'page' : undefined} aria-label={`Page ${item}`} onClick={() => go(item)}>{item}</button></li>)}
      <li><button type="button" className="page-numbers-step" disabled={disabled || current >= pageCount} onClick={() => go(current + 1)} aria-label="Next page">Next <ChevronRight size={16} aria-hidden="true" /></button></li>
    </ol>
  </nav>;
}
