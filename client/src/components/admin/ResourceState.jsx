export default function ResourceState({ loading, error, empty, emptyText, retry }) {
  if (loading) return <div className="resource-state" role="status">Loading records…</div>;
  if (error) return <div className="resource-state" role="alert"><p>{error}</p><button type="button" className="secondary" onClick={retry}>Retry</button></div>;
  if (empty) return <div className="resource-state"><h3>{emptyText}</h3><p>Create a record or adjust your filters to get started.</p></div>;
  return null;
}
export function Pagination({ data, page, onPage }) {
  const pages = Math.max(1, Math.ceil(data.total / data.limit));
  return <footer className="pagination"><span>{data.total} records · Page {page} of {pages}</span><div><button type="button" className="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button><button type="button" className="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button></div></footer>;
}
