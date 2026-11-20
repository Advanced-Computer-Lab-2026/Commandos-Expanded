import { useState } from 'react';

/** Present long collections one record at a time without a scrolling page. */
export default function PagedItems({ items, renderItem, label = 'Records', getKey = item => item.id || item._id }) {
  const [selection, setSelection] = useState(0);
  const page = Math.max(0, Math.min(selection, items.length - 1));
  return <div className="paged-items">
    {items.length > 1 && <nav className="paged-items-navigation" aria-label={`${label} pages`}>
      <button type="button" className="secondary" disabled={page === 0} onClick={() => setSelection(page - 1)}>Previous</button>
      <span role="status">{label} {page + 1} of {items.length}</span>
      <button type="button" className="secondary" disabled={page >= items.length - 1} onClick={() => setSelection(page + 1)}>Next</button>
    </nav>}
    {items.map((item, index) => <div className="paged-item" key={getKey(item) || index} hidden={index !== page}>{renderItem(item)}</div>)}
  </div>;
}
