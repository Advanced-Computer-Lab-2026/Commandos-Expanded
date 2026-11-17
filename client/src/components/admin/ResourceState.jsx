import PortalState from '../layout/PortalState';
import PageNumbers from '../common/PageNumbers';
export default function ResourceState({ loading, error, empty, emptyText, retry }) {
  if (loading) return <PortalState tone="loading" title="Loading records" />;
  if (error) return <PortalState tone="error" title="Records could not be loaded" description={error} actionLabel="Try again" onAction={retry} />;
  if (empty) return <PortalState title={emptyText || 'No records to display'} description="Records will appear here when available. If you applied filters, try adjusting them." />;
  return null;
}
export function Pagination({ data, page, onPage, noun = 'records' }) {
  return <PageNumbers page={page} total={data.total || 0} limit={data.limit || 10} noun={noun} onPage={onPage} />;
}
