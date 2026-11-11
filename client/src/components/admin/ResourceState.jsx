import PortalState from '../layout/PortalState';
export default function ResourceState({ loading, error, empty, emptyText, retry }) {
  if (loading) return <PortalState tone="loading" title="Loading records" />;
  if (error) return <PortalState tone="error" title="Records could not be loaded" description={error} actionLabel="Try again" onAction={retry} />;
  if (empty) return <PortalState title={emptyText || 'No records to display'} description="Records will appear here when available. If you applied filters, try adjusting them." />;
  return null;
}
export function Pagination({ data, page, onPage }) {
  const pages = Math.max(1, Math.ceil(data.total / data.limit));
  return <footer className="pagination"><span>{data.total} records · Page {page} of {pages}</span><div><button type="button" className="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button><button type="button" className="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button></div></footer>;
}
