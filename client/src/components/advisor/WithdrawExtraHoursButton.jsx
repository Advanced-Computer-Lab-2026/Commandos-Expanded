import { useState } from 'react';
import ConfirmDialog from '../layout/ConfirmDialog';
import * as api from '../../api/extraHoursWorkflowApi';

const WithdrawExtraHoursButton = ({ requestId, onWithdrawSuccess }) => {
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');

  const handleWithdraw = async () => {
    setLoading(true);
    setError('');
    try {
      await api.withdrawExtraHoursRequest(requestId);
      setConfirming(false);
      onWithdrawSuccess();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not withdraw this request.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="withdraw-extra-hours-action">
      <button type="button" className="withdraw-extra-hours-trigger" onClick={() => { setError(''); setConfirming(true); }}>
        Withdraw
      </button>
      {confirming && <ConfirmDialog title="Withdraw this request?" description="This request is still awaiting Coordinator approval. Withdrawing cancels the application and cannot be undone." confirmLabel="Confirm withdrawal" destructive busy={loading} onConfirm={handleWithdraw} onClose={() => setConfirming(false)}>{error && <p className="withdraw-confirm-error" role="alert">{error}</p>}</ConfirmDialog>}
    </div>
  );
};

export default WithdrawExtraHoursButton;
