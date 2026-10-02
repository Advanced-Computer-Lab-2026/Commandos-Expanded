import Modal from './Modal';
import ResourceState from './ResourceState';
import { useResource } from './adminHooks';
export default function RecordModal({ loader, id, onClose, children }) {
  const record = useResource(loader, id);
  if (record.loading || record.error) return <Modal title="Loading record" onClose={onClose}><ResourceState loading={record.loading} error={record.error} retry={record.reload} /></Modal>;
  return children(record.data);
}
