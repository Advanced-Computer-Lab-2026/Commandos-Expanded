import { useParams } from 'react-router-dom';
import SlotChangeDetailDrawer from '../../components/staff/SlotChangeDetailDrawer';
import '../../components/staff/slotChange.css';

export default function SlotChangeRequestDetailsPage() {
  const { requestId } = useParams();
  return <div className="sc-request-details-page">
    <SlotChangeDetailDrawer key={requestId} requestId={requestId} />
  </div>;
}
