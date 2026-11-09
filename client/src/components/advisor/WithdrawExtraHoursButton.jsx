import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';
import * as api from '../../api/extraHoursWorkflowApi';

const WithdrawExtraHoursButton = ({ requestId, onWithdrawSuccess }) => {
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!confirming) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscape = event => {
      if (event.key === 'Escape' && !loading) setConfirming(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('keydown', closeOnEscape);
      document.body.style.overflow = previousOverflow;
    };
  }, [confirming, loading]);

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
      {confirming && createPortal(
        <div className="withdraw-confirm-overlay" onMouseDown={event => event.target === event.currentTarget && !loading && setConfirming(false)}>
          <section className="withdraw-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="withdraw-confirm-title" aria-describedby="withdraw-confirm-description">
            <header className="withdraw-confirm-header">
              <span><AlertTriangle size={21} /></span>
              <button type="button" className="withdraw-confirm-close" onClick={() => setConfirming(false)} disabled={loading} aria-label="Close confirmation"><X size={18} /></button>
            </header>
            <h2 id="withdraw-confirm-title">Withdraw this request?</h2>
            <p id="withdraw-confirm-description">This request is still awaiting Coordinator approval. Withdrawing it will cancel the application, and it can’t be undone.</p>
            {error && <p className="withdraw-confirm-error" role="alert">{error}</p>}
            <footer className="withdraw-confirm-actions">
              <button type="button" className="withdraw-extra-hours-cancel" onClick={() => setConfirming(false)} disabled={loading} autoFocus>Keep request</button>
              <button type="button" className="withdraw-extra-hours-submit" onClick={handleWithdraw} disabled={loading}>
                {loading ? 'Withdrawing…' : 'Confirm withdrawal'}
              </button>
            </footer>
          </section>
        </div>,
        document.body,
      )}
    </div>
  );
};

export default WithdrawExtraHoursButton;
